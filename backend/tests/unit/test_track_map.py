from scheduler.domain.track.track_map import BLOCKS, INTERLOCK_GROUPS, LINKS, NODES, PLATFORMS


def test_track_map_has_the_yard_six_platforms_and_fourteen_blocks() -> None:
    assert len(PLATFORMS) == 6
    assert tuple(f"B{number}" for number in range(1, 15)) == BLOCKS
    assert len(set(NODES)) == 21


def test_every_link_joins_two_nodes() -> None:
    assert {node for link in LINKS for node in link} == set(NODES)


def test_two_way_links_go_both_ways() -> None:
    for start, end in (("Y", "B1"), ("B1", "P1A"), ("Y", "B2"), ("B2", "P1B")):
        assert (start, end) in LINKS
        assert (end, start) in LINKS


def test_one_way_links_go_one_way() -> None:
    for start, end in (("P1A", "B3"), ("B3", "B5"), ("B6", "B8"), ("B12", "B13"), ("B13", "P1A")):
        assert (start, end) in LINKS
        assert (end, start) not in LINKS


def test_track_map_has_twenty_eight_links() -> None:
    assert len(LINKS) == 28


def test_interlock_groups_hold_disjoint_blocks() -> None:
    members = [block for group in INTERLOCK_GROUPS for block in group]
    assert len(members) == len(set(members)) == 10
    assert set(members) <= set(BLOCKS)
