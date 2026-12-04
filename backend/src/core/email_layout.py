"""The one design every email uses, matching the "Reset your password" email. All text passed in is escaped here."""
import re
from html import escape

FONT = "font-family:'Segoe UI',Arial,Helvetica,sans-serif"
_TEXT_TAG = re.compile(r"<(td|p|h1|a|div)\b([^>]*)>")


def with_font(html: str) -> str:
    """Put the font on every element that holds text. Many mail apps drop the body's style and fall back to Times."""
    def add(match: re.Match) -> str:
        tag, rest = match.groups()
        if "font-family" in rest:
            return match.group(0)
        if 'style="' in rest:
            return f"<{tag}{rest.replace('style=' + chr(34), 'style=' + chr(34) + FONT + ';', 1)}>"
        return f'<{tag} style="{FONT}"{rest}>'

    return _TEXT_TAG.sub(add, html)


def _p(text: str, extra: str = "margin:0 0 16px") -> str:
    return f'<p style="{extra};font-size:15px;line-height:1.7;color:#5E6678">{escape(text)}</p>'


def render(
    *, eyebrow: str, heading: str, reason: str, name: str | None = None, intro: list[str] = (),
    details: list[tuple[str, object]] = (), sections: list[tuple[str, list[tuple[str, str | None]]]] = (),
    button: tuple[str, str] | None = None, note: str | None = None, logo_url: str | None = None,
    footer: str = "",
) -> str:
    """`details` are label/value rows (empty values are left out); `sections` are titled lists of (text, link)."""
    if logo_url:
        logo = f'<img src="{escape(logo_url)}" width="40" height="40" alt="TOFAA" style="display:block;border:0;border-radius:10px">'
    else:
        logo = ('<div style="width:40px;height:40px;line-height:40px;border-radius:10px;background:#0B6B57;color:#fff;'
                'font-size:20px;font-weight:700;text-align:center">T</div>')
    body = _p(f"Hello {name.strip()},") if name and name.strip() else ""
    body += "".join(_p(line) for line in intro)
    rows = [(label, value) for label, value in details if value not in (None, "")]
    if rows:
        body += '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:8px 0 22px;background:#E6F2EF;border-radius:10px">'
        body += "".join(
            f'<tr><td valign="top" style="padding:10px 16px;font-size:13px;color:#5E6678;width:38%">{escape(label)}</td>'
            f'<td valign="top" style="padding:10px 16px 10px 0;font-size:14px;font-weight:600;color:#085746;word-break:break-word">{escape(str(value))}</td></tr>'
            for label, value in rows
        ) + "</table>"
    for title, items in sections:
        body += f'<p style="margin:20px 0 6px;font-size:13px;font-weight:700;color:#161B26">{escape(title)}</p>'
        body += '<table role="presentation" width="100%" cellspacing="0" cellpadding="0">'
        for text, url in items:
            shown = f'<a href="{escape(url)}" style="color:#0B6B57">{escape(text)}</a>' if url else escape(text)
            body += f'<tr><td style="padding:9px 0;border-bottom:1px solid #E3E5EB;font-size:14px;line-height:1.5;color:#161B26">{shown}</td></tr>'
        body += "</table>"
    if button:
        label, url = button
        body += (f'<table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0 0"><tr><td bgcolor="#0B6B57" style="border-radius:8px">'
                 f'<a href="{escape(url)}" style="display:inline-block;padding:14px 28px;color:#fff;text-decoration:none;font-size:14px;font-weight:600;border-radius:8px">{escape(label)}</a></td></tr></table>')
    if note:
        body += _p(note, "margin:22px 0 0")
    if button:
        body += ('<hr style="margin:26px 0 18px;border:0;border-top:1px solid #E3E5EB">'
                 '<p style="margin:0;color:#5E6678;font-size:12px;line-height:1.6">If the button doesn’t work, copy and paste this link into your browser:<br>'
                 f'<a href="{escape(button[1])}" style="color:#0B6B57;word-break:break-all">{escape(button[1])}</a></p>')
    return with_font(f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{escape(heading)}</title></head>
<body style="margin:0;background:#F5F7F9;{FONT};color:#161B26">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F5F7F9;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="width:100%;max-width:560px;background:#fff;border:1px solid #E3E5EB;border-radius:16px;overflow:hidden;text-align:left">
<tr><td bgcolor="#0B2B24" style="background:#0B2B24;padding:24px 36px"><table role="presentation" cellspacing="0" cellpadding="0"><tr>
<td style="padding-right:12px">{logo}</td><td style="color:#fff;font-size:20px;font-weight:700;letter-spacing:1px">TOFAA</td></tr></table></td></tr>
<tr><td bgcolor="#0B6B57" style="background:#0B6B57;height:4px;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:36px">
<p style="margin:0 0 12px;color:#0B6B57;font-size:12px;font-weight:700;letter-spacing:1.5px">{escape(eyebrow.upper())}</p>
<h1 style="margin:0 0 18px;font-size:26px;line-height:1.25;color:#161B26">{escape(heading)}</h1>
{body}
</td></tr>
<tr><td bgcolor="#F5F7F9" style="padding:18px 36px;background:#F5F7F9;color:#5E6678;font-size:11px;line-height:1.6;border-top:1px solid #E3E5EB">{escape(reason)}{"<br>" + escape(footer) if footer else ""}</td></tr>
</table></td></tr></table></body></html>""")
