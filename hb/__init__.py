class HttpError(Exception):
    """A request Homebase refuses, with a sentence for the user."""

    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
