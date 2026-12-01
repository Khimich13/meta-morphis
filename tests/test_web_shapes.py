"""The app's TypeScript interfaces in web/src/lib mirror the shapes of the
files the export writes, by hand. A field renamed or added on one side
only still type-checks in the app, which then reads undefined on the
phone, so these tests compare each shape's fields with its interface's,
and that each may be None exactly where the interface allows null.
"""

import re
from functools import cache
from pathlib import Path
from types import NoneType
from typing import Any, get_args, get_type_hints, is_typeddict

import pytest

from meta_morphis.export import CardsFile, ExportFile, FormatsFile

LIB = Path(__file__).parents[1] / "web" / "src" / "lib"

# The interface for each shape is named as the shape, but for these
APP_NAMES = {"ExportCard": "Card", "ExportFile": "CardFile"}


def every_shape() -> list[Any]:
    """The files the export writes, then every shape inside them: BackSide
    in ExportCard's `back`, SplitHalf in its `halves` list"""
    shapes: list[Any] = [ExportFile, CardsFile, FormatsFile]
    # The list grows as the loop goes, so the shapes found are looked into too
    for shape in shapes:
        for hint in get_type_hints(shape).values():
            shapes += [inner for inner in typed_dicts(hint) if inner not in shapes]
    return shapes


def typed_dicts(hint: Any) -> list[Any]:
    if is_typeddict(hint):
        return [hint]
    return [inner for arg in get_args(hint) for inner in typed_dicts(arg)]


@cache
def app_interfaces() -> dict[str, dict[str, bool]]:
    """Every exported interface in web/src/lib, as its fields, each with
    whether its type allows null"""
    found: dict[str, dict[str, bool]] = {}
    for path in sorted(LIB.glob("*.ts")):
        text = path.read_text()
        for name, body in re.findall(
            r"^export interface (\w+) \{\n(.*?)^\}", text, re.MULTILINE | re.DOTALL
        ):
            assert name not in found, f"Two interfaces named {name} in {LIB}"
            fields = re.findall(r"^  (\w+): (.+);$", body, re.MULTILINE)
            found[name] = {field: "| null" in type_ for field, type_ in fields}
    return found


@pytest.mark.parametrize("shape", every_shape(), ids=lambda shape: shape.__name__)
def test_the_app_mirrors_each_shape(shape: Any) -> None:
    app_name = APP_NAMES.get(shape.__name__, shape.__name__)
    assert app_name in app_interfaces(), f"No interface {app_name} in {LIB}"
    fields = {
        field: NoneType in get_args(hint)
        for field, hint in get_type_hints(shape).items()
    }
    assert fields == app_interfaces()[app_name]
