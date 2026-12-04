"""Every piece of email text carries its own font, so mail apps cannot fall back to Times."""
import re

from src.core.email_layout import FONT, render


def test_every_text_element_has_the_font():
    html = render(eyebrow="Update", heading="Hi", reason="Why", name="Asha", intro=["One"], details=[("A", "B")],
                  sections=[("List", [("Item", "https://x.test")])], button=("Open", "https://x.test"), note="Note")
    tags = re.findall(r"<(?:td|p|h1|a|div)\b[^>]*>", html)
    assert tags and all(tag.count("font-family") == 1 and tag.count("style=") == 1 for tag in tags)
    assert FONT in html and "Inter" not in html
