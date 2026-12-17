from collections.abc import Iterable

YARD = "Y"
PLATFORMS = ("P1A", "P1B", "P2A", "P2B", "P3A", "P3B")
BLOCKS = tuple(f"B{number}" for number in range(1, 15))
NODES = (YARD, *PLATFORMS, *BLOCKS)

TWO_WAY_CHAINS = (
    ("Y", "B1", "P1A"),
    ("Y", "B2", "P1B"),
)
ONE_WAY_CHAINS = (
    ("P1A", "B3", "B5", "P2A"),
    ("P1B", "B4", "B5", "P2A"),
    ("P2A", "B6", "B7", "P3A"),
    ("P2A", "B6", "B8", "P3B"),
    ("P3A", "B10", "B11", "P2B"),
    ("P3B", "B9", "B11", "P2B"),
    ("P2B", "B12", "B14", "P1B"),
    ("P2B", "B12", "B13", "P1A"),
)


def _links(chains: Iterable[tuple[str, ...]]) -> set[tuple[str, str]]:
    return {link for chain in chains for link in zip(chain, chain[1:], strict=False)}


LINKS = frozenset(
    _links(ONE_WAY_CHAINS)
    | _links(TWO_WAY_CHAINS)
    | {(end, start) for start, end in _links(TWO_WAY_CHAINS)}
)

INTERLOCK_GROUPS = (
    frozenset({"B1", "B2"}),
    frozenset({"B3", "B4", "B13", "B14"}),
    frozenset({"B7", "B8", "B9", "B10"}),
)
