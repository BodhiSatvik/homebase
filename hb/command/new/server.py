"""What this page answers. Its rows lie in Homebase's data folder, in pages/ID/ID.json, and not beside this file."""
import uuid


def add(app):
    def shown(query=None):
        return {"rows": app.store.read("ID.json", [])}

    def save(body):
        """{title} adds a row, and {id, done} ticks one. The user reads the words of a ValueError."""
        with app.store.lock:
            rows = shown()["rows"]
            if "id" in body:
                rows = [{**r, "done": bool(body["done"])} if r["id"] == body["id"] else r for r in rows]
            else:
                title = " ".join(str(body["title"]).split())
                if not 0 < len(title) <= 200:
                    raise ValueError("a line is 1 to 200 characters")
                rows.append({"id": uuid.uuid4().hex[:8], "title": title, "done": False})
            app.store.write("ID.json", rows)
        return shown()

    app.gets["/api/ID"] = shown
    app.posts["/api/ID/save"] = save


def demo(app):
    """Invented rows, only for the pictures of ./homebase look."""
    app.store.write("ID.json", [{"id": "a", "title": "The first made-up line", "done": True}, {"id": "b", "title": "Another one", "done": False}])
