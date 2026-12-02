"""The app's TypeScript interfaces in web/src/lib mirror the shapes of the
files the export writes, by hand. A field renamed or added on one side
only still type-checks in the app, which then reads undefined on the
phone, so these tests compare each shape's fields with its interface's,
and that each may be None exactly where the interface allows null.

A row written as an array rather than an object - a NamedTuple here, a
tuple type with named places in the app - is compared the same way,
and in order too, as the app reads its fields by place.
"""

import re
from functools import cache
from pathlib import Path
from types import NoneType
from typing import Any, get_args, get_type_hints, is_typeddict

import pytest

from meta_morphis.export import CardsFile, ExportFile, FormatsFile
from meta_morphis.export_search import SearchFile

LIB = Path(__file__).parents[1] / "web" / "src" / "lib"

# The interface for each shape is named as the shape, but for these
APP_NAMES = {"ExportCard": "Card", "ExportFile": "CardFile"}


def every_shape() -> list[Any]:
    """The files the export writes, then every shape inside them: BackSide
    in ExportCard's `back`, SplitHalf in its `halves` list"""
    shapes: list[Any] = [ExportFile, CardsFile, FormatsFile, SearchFile]
    # The list grows as the loop goes, so the shapes found are looked into too
    for shape in shapes:
        for hint in get_type_hints(shape).values():
            shapes += [inner for inner in shapes_in(hint) if inner not in shapes]
    return shapes


def is_row(hint: Any) -> bool:
    """A NamedTuple: a tuple with named fields"""
    return (
        isinstance(hint, type) and issubclass(hint, tuple) and "_fields" in vars(hint)
    )


def shapes_in(hint: Any) -> list[Any]:
    if is_typeddict(hint) or is_row(hint):
        return [hint]
    return [inner for arg in get_args(hint) for inner in shapes_in(arg)]


@cache
def app_shapes() -> dict[str, dict[str, bool]]:
    """Every exported interface in web/src/lib, and every exported tuple
    type with named places, one a line, as its fields in order, each with
    whether its type allows null"""
    found: dict[str, dict[str, bool]] = {}
    for path in sorted(LIB.glob("*.ts")):
        text = path.read_text()
        shapes = [
            (name, re.findall(r"^  (\w+): (.+);$", body, re.MULTILINE))
            for name, body in re.findall(
                r"^export interface (\w+) \{\n(.*?)^\}", text, re.MULTILINE | re.DOTALL
            )
        ] + [
            (name, re.findall(r"^  (\w+): (.+),$", body, re.MULTILINE))
            for name, body in re.findall(
                r"^export type (\w+) = \[\n(.*?)^\];", text, re.MULTILINE | re.DOTALL
            )
        ]
        for name, fields in shapes:
            assert name not in found, f"Two shapes named {name} in {LIB}"
            found[name] = {field: "| null" in type_ for field, type_ in fields}
    return found


@pytest.mark.parametrize("shape", every_shape(), ids=lambda shape: shape.__name__)
def test_the_app_mirrors_each_shape(shape: Any) -> None:
    app_name = APP_NAMES.get(shape.__name__, shape.__name__)
    assert app_name in app_shapes(), f"No interface {app_name} in {LIB}"
    fields = {
        field: NoneType in get_args(hint)
        for field, hint in get_type_hints(shape).items()
    }
    app_fields = app_shapes()[app_name]
    if is_row(shape):
        assert list(fields.items()) == list(app_fields.items())
    else:
        assert fields == app_fields
