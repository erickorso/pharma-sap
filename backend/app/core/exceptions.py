from app.schemas.response import InvalidParam


class PharmaError(Exception):
    def __init__(
        self,
        *,
        status_code: int,
        code: str,
        title: str,
        detail: str,
        type_slug: str = "general",
        instance: str | None = None,
        invalid_params: list[InvalidParam] | None = None,
    ) -> None:
        self.status_code = status_code
        self.code = code
        self.title = title
        self.detail = detail
        self.type_slug = type_slug
        self.instance = instance
        self.invalid_params = invalid_params
        super().__init__(detail)
