from pydantic import BaseModel

from scheduler.domain.generation import generation


class MinimumInterval(BaseModel):
    minimum_interval_s: int


class GenerationPreview(generation.GenerationPreview):
    removed_service_count: int


class ScheduleGeneration(generation.GenerationInput):
    schedule_version: str
