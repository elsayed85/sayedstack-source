"""Integration tests. They need Docker and run only when SAYEDSTACK_INTEGRATION=1."""

import os
import shutil
import unittest


def require_tools(*tools):
    """Skip the decorated test case unless integration tests are enabled and tools exist."""
    if os.environ.get("SAYEDSTACK_INTEGRATION") != "1":
        return unittest.skip("set SAYEDSTACK_INTEGRATION=1 to run integration tests")
    missing = [tool for tool in tools if shutil.which(tool) is None]
    if missing:
        return unittest.skip(f"missing tools: {', '.join(missing)}")
    return lambda case: case
