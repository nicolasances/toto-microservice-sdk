
from dataclasses import dataclass
from typing import Any, Awaitable, Callable, Optional

from fastapi import Request

from totoms.model.PathOptions import PathOptions


@dataclass
class APIEndpoint: 
    """Configuration for a single API endpoint."""
    method: str
    path: str
    delegate: Callable[[Request], Awaitable[Any]]
    options: Optional[PathOptions] = None
