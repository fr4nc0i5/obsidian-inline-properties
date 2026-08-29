# Performance

## Index design

Vault properties are indexed incrementally rather than rebuilt after every
change:

- A `Map<filePath, IndexedFile>` locates the source file and its cached
  frontmatter in expected constant time.
- Resolving a cross-vault reference performs one map lookup followed by a short
  property-path traversal. Local properties retain precedence.
- Every indexed file owns its autocomplete keys, while a global `Set` provides
  fast insertion and removal when the file changes, is renamed, or is deleted.
- Metadata changes replace only the changed file's entries. Switching notes
  rebuilds only the active note's small local-property index.
- Autocomplete returns at most the best 100 matches and computes value previews
  only for suggestions Obsidian renders.

For `F` files, `P` total property paths, and `p` properties in one changed file,
initial indexing remains `O(P)`, while a metadata update is reduced from `O(P)`
to `O(p)`. Variable lookup is expected `O(1)` for the file plus `O(depth)` for
the nested property. Rendering many references is therefore linear in the
number of rendered references, without a vault-wide scan per reference.

## Synthetic benchmark

The benchmark uses Obsidian-compatible in-memory metadata caches with eight
properties per note, including nested values, spread across 100 folders. It
exercises the production `VaultProperties` implementation.

Run the default 10k/50k/100k suite with:

```bash
npm run bench:massive-vault
```

Or select the sizes and vault shape:

```bash
npm run bench:massive-vault -- --notes=10000,50000 --properties=8 --folders=100
```

### Before and after at 100,000 notes

The following are representative single-run measurements collected in the same
development environment with Node 26.7.0. The old index contained about 1.3
million paths, including structural folder/file nodes; the new index contains
about 1.2 million actual frontmatter paths. Both expose 1,000,010 variable
candidates, including the active note's local entries.

| Operation | Before | Incremental index | Change |
|---|---:|---:|---:|
| Initial index | 2,628.1 ms | 975.2 ms | 2.7x faster |
| Active-note change | 2,580.9 ms | 0.1 ms | over 25,000x faster |
| One metadata change | 2,653.9 ms | 0.1 ms | over 25,000x faster |
| Autocomplete preparation | 3,864.7 ms | 22.3 ms | 173x faster |
| 10,000 property lookups | 23.4 ms | 13.5 ms | 1.7x faster |
| Peak index heap growth | 859.6 MB | 118.2 MB | 7.3x lower |

Sub-millisecond results are close to timer resolution and should be read as
“under 1 ms,” not as precise tenth-millisecond guarantees.

### Optimized scaling

| Notes | Property paths | Initial index | Metadata update | Autocomplete prep | Retained index heap |
|---:|---:|---:|---:|---:|---:|
| 10,000 | 120,012 | 67.2 ms | 0.2 ms | 2.5 ms | 10.2 MB |
| 50,000 | 600,012 | 431.4 ms | 0.1 ms | 11.6 ms | 47.6 MB |
| 100,000 | 1,200,012 | 975.2 ms | 0.1 ms | 22.3 ms | 95.2 MB |

At 100,000 notes, 10,000 known-variable membership checks take 10.7 ms.
These checks previously searched the complete flattened path array for every
rendered reference; they now use the per-file index directly.

## Limits

This benchmark isolates plugin-side metadata indexing. It does not measure
Obsidian's disk I/O or Markdown parsing, fuzzy scoring for a particular query,
or CodeMirror/Reading View DOM rendering. Real timings vary with hardware,
frontmatter shape, path lengths, open editor count, and the number of visible
references.
