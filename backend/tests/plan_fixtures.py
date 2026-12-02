"""Plans for tests: four plans like those of a hosted Brick DNN, with round numbers.

Tests of limits, billing and the business report use these, so that they do not change when
the operator of brickdnn.com changes prices or allowances. What that site really sells is
checked in test_site_plans.py against deploy/sites/brickdnn.com/settings.env.
"""

from __future__ import annotations

from typing import Any

PLANS: dict[str, dict[str, Any]] = {
    "free": {
        "name": "Free",
        "price": 0,
        "cpu_hours_per_month": 0.5,
        "storage_gb": 0.5,
        "cpu_minutes_per_run": 15,
        "concurrent_trainings": 1,
        "priority": 0,
    },
    "starter": {
        "name": "Starter",
        "price": 5,
        "cpu_hours_per_month": 10,
        "storage_gb": 3,
        "cpu_minutes_per_run": 60,
        "concurrent_trainings": 1,
        "priority": 1,
        "overage_price_per_cpu_hour": 0.4,
    },
    "plus": {
        "name": "Plus",
        "price": 14,
        "cpu_hours_per_month": 30,
        "storage_gb": 10,
        "cpu_minutes_per_run": 180,
        "concurrent_trainings": 1,
        "priority": 2,
        "overage_price_per_cpu_hour": 0.4,
    },
    "pro": {
        "name": "Pro",
        "price": 45,
        "cpu_hours_per_month": 120,
        "storage_gb": 50,
        "cpu_minutes_per_run": 480,
        "concurrent_trainings": 2,
        "priority": 3,
        "overage_price_per_cpu_hour": 0.4,
    },
}

DEFAULT_PLAN = "free"
