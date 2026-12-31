def add(app):
    lines = lambda: app.store.read("jots.json", ["The first one"])

    def save(body):
        if not body["line"].strip():
            raise ValueError("there is nothing to keep")
        with app.store.lock:
            app.store.write("jots.json", [*lines(), body["line"]])
        return {}

    def lose(body):
        return {"found": {}["nothing"]}

    app.gets["/api/jots"] = lambda query: {"lines": lines()}
    app.posts.update({"/api/jots/add": save, "/api/jots/lose": lose})
