#!/usr/bin/env python3
"""Extract a real subcircuit from the FlyWire FAFB v783 connectome.

The full connectome is a ~852 MB table of neuron-to-neuron connections
(proofread_connections_783.feather, Zenodo 10676866, CC BY 4.0). This
tool pulls the neighbourhood around one neuron (or the most-connected
neurons overall) out of that table and writes a small JSON graph —
the same kind of subcircuit selection the viral fly demos start from
(e.g. Fly Dino uses 80 selected MaleCNS cells) before they attach
sensors, actions and a trainable readout.

Usage:
    python3 tools/extract_flywire_subcircuit.py [--root ROOT_ID] [--hops 2]
                                                [--max-neurons 300]
                                                [--file path/to/connections.feather]

If the feather file is missing it is downloaded from Zenodo (~852 MB).
Requires pyarrow:  pip install pyarrow
Output: data/subcircuit-<root|hub>.json  { neurons: [...], edges: [...] }
"""

import argparse
import json
import subprocess
import sys
from collections import defaultdict, deque
from pathlib import Path

ZENODO_URL = (
    "https://zenodo.org/records/10676866/files/"
    "proofread_connections_783.feather?download=1"
)
DEFAULT_FILE = Path(__file__).resolve().parent.parent / "data" / "proofread_connections_783.feather"
MIN_SYNS = 5  # FlyWire convention: >=5 synapses counts as a connection


def ensure_file(path: Path) -> Path:
    if path.exists():
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    print(f"Downloading the FlyWire v783 connection table (~852 MB) to {path} ...")
    subprocess.run(["curl", "-L", "-o", str(path), ZENODO_URL], check=True)
    return path


def load_edges(path: Path):
    try:
        import pyarrow.feather as feather
    except ImportError:
        sys.exit("pyarrow is required:  pip install pyarrow")
    table = feather.read_table(path, columns=None)
    names = table.column_names
    pre_col = "pre_pt_root_id" if "pre_pt_root_id" in names else names[0]
    post_col = "post_pt_root_id" if "post_pt_root_id" in names else names[1]
    syn_col = "syn_count" if "syn_count" in names else None
    pre = table.column(pre_col).to_pylist()
    post = table.column(post_col).to_pylist()
    syn = table.column(syn_col).to_pylist() if syn_col else [1] * len(pre)
    edges = [(a, b, int(s)) for a, b, s in zip(pre, post, syn) if s >= MIN_SYNS]
    print(f"{len(edges):,} connections with >= {MIN_SYNS} synapses")
    return edges


def pick_root(edges):
    degree = defaultdict(int)
    for a, b, s in edges:
        degree[a] += s
        degree[b] += s
    return max(degree, key=degree.get)


def neighbourhood(edges, root, hops, max_neurons):
    adj = defaultdict(list)
    for a, b, s in edges:
        adj[a].append((b, s))
        adj[b].append((a, s))
    seen = {root}
    frontier = deque([(root, 0)])
    while frontier and len(seen) < max_neurons:
        node, depth = frontier.popleft()
        if depth >= hops:
            continue
        for nxt, _ in adj[node]:
            if nxt not in seen:
                seen.add(nxt)
                frontier.append((nxt, depth + 1))
                if len(seen) >= max_neurons:
                    break
    sub = [(a, b, s) for a, b, s in edges if a in seen and b in seen]
    return seen, sub


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--root", type=int, default=None, help="FlyWire root id to centre on (default: biggest hub)")
    ap.add_argument("--hops", type=int, default=2)
    ap.add_argument("--max-neurons", type=int, default=300)
    ap.add_argument("--file", type=Path, default=DEFAULT_FILE)
    args = ap.parse_args()

    path = ensure_file(args.file)
    edges = load_edges(path)
    root = args.root if args.root is not None else pick_root(edges)
    neurons, sub_edges = neighbourhood(edges, root, args.hops, args.max_neurons)

    out = {
        "source": "FlyWire FAFB v783 (Dorkenwald et al., Nature 2024), Zenodo 10676866, CC BY 4.0",
        "root": root,
        "hops": args.hops,
        "minSynapsesPerConnection": MIN_SYNS,
        "neurons": sorted(int(n) for n in neurons),
        "edges": [
            {"pre": int(a), "post": int(b), "synapses": int(s)} for a, b, s in sub_edges
        ],
    }
    out_path = Path(__file__).resolve().parent.parent / "data" / f"subcircuit-{root}.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(out, indent=1))
    print(f"Wrote {out_path}: {len(out['neurons'])} neurons, {len(out['edges'])} edges around root {root}")


if __name__ == "__main__":
    main()
