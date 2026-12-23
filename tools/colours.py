"""The colours after a change are a subset of those before it.

python3 tools/colours.py <before url> <after url> [width]   (two running copies of the page, same data)

Opens every page of both headless (WebKit), reads the computed colours of every element drawn (text, surfaces, borders,
shadows, gradients, SVG fill and stroke, before and after marks), and prints the solid colours the second draws that the
first does not. A colour seen through at another strength counts as the same colour. Only GET is allowed. Exits 1 when
there is one.
"""
import re
import sys
from playwright.sync_api import sync_playwright

PAGES = ['', 'approvals', 'suggested', 'goals', 'overview', 'overview/decide', 'runs', 'proactive', 'inbox', 'upcoming', 'memory', 'permissions',
         'permissions/all', 'outbox', 'people', 'connections', 'bots', 'groups', 'pages', 'settings', 'bots/new', 's/new']
READ = """() => { const out = {};
  const props = ['color', 'backgroundColor', 'backgroundImage', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'boxShadow', 'fill', 'stroke', 'outlineColor'];
  const add = (cs, el) => { for (const p of props) {
      if (p.startsWith('border') && !parseFloat(cs[p.replace('Color', 'Width')])) continue;
      if (p === 'outlineColor' && cs.outlineStyle === 'none') continue;
      for (const m of String(cs[p]).matchAll(/rgba?\\(([^)]*)\\)/g)) { const n = m[1].split(/[,/ ]+/).filter(Boolean).map(Number);
        if (n[3] === 0) continue; const k = n.slice(0, 3).join(','); out[k] = out[k] || `${el} ${p}`; } } };
  for (const el of document.querySelectorAll('body, body *')) { if (!el.getClientRects().length || el.closest('iframe, video')) continue;
    const name = el.tagName.toLowerCase() + '.' + String(el.getAttribute('class') || '').split(' ').join('.');
    add(getComputedStyle(el), name);
    for (const pseudo of ['::before', '::after']) { const cs = getComputedStyle(el, pseudo); if (cs.content !== 'none') add(cs, name + pseudo); } }
  return out; }"""


def colours(browser, base, width):
    seen = {}
    context = browser.new_context(viewport={'width': width, 'height': 900})
    context.route('**/*', lambda r: r.continue_() if r.request.method in ('GET', 'HEAD', 'OPTIONS') else r.abort())
    for path in PAGES:
        page = context.new_page()
        page.goto(f'{base}/console/{path}')
        page.wait_for_timeout(3000)
        for colour, where in page.evaluate(READ).items():
            seen.setdefault(colour, f'/{path} {where}')
        page.close()
    context.close()
    return seen


def main():
    before, after = sys.argv[1].rstrip('/'), sys.argv[2].rstrip('/')
    width = int(sys.argv[3]) if len(sys.argv) > 3 else 1440
    with sync_playwright() as pw:
        browser = pw.webkit.launch(headless=True)
        old, new = colours(browser, before, width), colours(browser, after, width)
        browser.close()
    added = {c: w for c, w in new.items() if c not in old}
    print(f'before {len(old)} colours, after {len(new)}, new {len(added)}')
    for colour, where in added.items():
        print(f'  rgb({colour})  {re.sub(chr(46) + "+$", "", where)}')
    return 1 if added else 0


if __name__ == '__main__':
    sys.exit(main())
