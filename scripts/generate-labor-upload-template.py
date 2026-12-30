# 由指定同意書 PDF 產生 SVG 底稿及套印座標：保留原字形與顏色，移除「、藥品、醫材」後重排標題與所在段落。
# 依賴：PyMuPDF==1.26.7；從專案根目錄執行，不修改來源 PDF。
from pathlib import Path
import sys, json, xml.etree.ElementTree as ET
sys.path.insert(0, str(Path('.local/python').resolve()))
import pymupdf

source = Path('預防保健表單電子檔/特約醫事機構上傳民眾自費檢驗(查)結果/自費檢驗（查）、藥物、醫材資料上傳個人資料蒐集處理及利用同意書.pdf')
doc = pymupdf.open(source)
assert len(doc) == 1
page = doc[0]
assert abs(page.rect.width - 595.32) < .01 and abs(page.rect.height - 841.92) < .01
assert '保留隨時取消本同意書之權利' in page.get_text()

# 院所只上傳自費檢驗（查）資料：原稿三處「、藥品、醫材」不列印（標題、資料種類、個人資料範圍）。
REMOVED = '、藥品、醫材'
SVG = '{http://www.w3.org/2000/svg}'
ET.register_namespace('', 'http://www.w3.org/2000/svg')
ET.register_namespace('xlink', 'http://www.w3.org/1999/xlink')
svg = ET.fromstring(page.get_svg_image(text_as_path=True))
parents = {child: parent for parent in svg.iter() for child in parent}
RIGHT = 503.4                       # 原稿內文右緣
NO_START = set('，、。；：！？）」』')    # 不可出現在行首
NO_END = set('（「『')                # 不可出現在行末

def matrix(element):
    return [float(v) for v in element.get('transform')[7:-1].split(',')]

glyphs = {}                         # (基線, x) → 同一字的填色與描邊
for element in svg.iter(SVG + 'use'):
    *_, x, y = matrix(element)
    glyphs.setdefault((round(y, 1), round(x, 1)), []).append(element)

def read_rows(top, bottom):
    """依閱讀順序取出字元；字寬取自原稿與下一字的距離。"""
    result = []
    for y in sorted({y for y, _ in glyphs if top <= y <= bottom}):
        xs = sorted(x for row, x in glyphs if row == y)
        for i, x in enumerate(xs):
            elements = glyphs[y, x]
            size = matrix(elements[0])[0]
            result.append(dict(char=elements[0].get('data-text'), x=x, y=y, size=size, elements=elements,
                               width=xs[i + 1] - x if i + 1 < len(xs) else size,
                               red=elements[0].get('fill') == '#ff0000'))
    while result[-1]['char'] == ' ':
        result.pop()
    return result

def remove_text(items, count):
    text = ''.join(item['char'] for item in items)
    assert len(text) == len(items) and text.count(REMOVED) == count, text
    while (start := ''.join(item['char'] for item in items).find(REMOVED)) >= 0:
        for item in items[start:start + len(REMOVED)]:
            for element in item['elements']:
                parents[element].remove(element)
        del items[start:start + len(REMOVED)]
        items[start - 1]['width'] = items[start - 1]['size']  # 原本因後接頓號而擠壓的「）」恢復全形

moved = ET.SubElement(svg, SVG + 'g')  # 重排後不再受原文字區塊的裁切框限制
positions = {}

def place(item, x, y):
    positions[item['y'], item['x']] = (x, y)
    item.update(new_x=x, new_y=y)
    for element in item['elements']:
        a, b, c, d, *_ = matrix(element)
        parents[element].remove(element)
        element.set('transform', f'matrix({a:g},{b:g},{c:g},{d:g},{x:.3f},{y:.3f})')
        moved.append(element)

def underline(items, offset, thickness):
    """紅字與空白填寫處的底線，依重排後位置逐列重畫。"""
    runs = []
    for item in items:
        kind = 'red' if item['red'] else 'blank' if item['char'] == ' ' else None
        end = item['new_x'] + item['width']
        if runs and runs[-1]['kind'] == kind and runs[-1]['y'] == item['new_y']:
            runs[-1]['end'] = end
        else:
            runs.append(dict(kind=kind, y=item['new_y'], start=item['new_x'], end=end))
    for run in runs:
        if run['kind']:
            ET.SubElement(moved, SVG + 'rect', {
                'x': f"{run['start']:.3f}", 'y': f"{run['y'] + offset:.3f}", 'width': f"{run['end'] - run['start']:.3f}",
                'height': f'{thickness}', 'fill': '#ff0000' if run['kind'] == 'red' else '#000000'})

# 移除標題與該段落原有底線，重排後重畫。
old_lines = [p for p in svg.iter(SVG + 'path')
             if any(mark in p.get('d', '') for mark in ('V747.7H', 'V625.3H', 'V589.3H', 'V553.26998H'))]
assert len(old_lines) == 4, len(old_lines)
for path in old_lines:
    parents[path].remove(path)

# 標題縮短後可排成一行，置中於原兩行之間。
title = read_rows(90, 116)
remove_text(title, 1)
x = (page.rect.width - sum(item['width'] for item in title)) / 2
for item in title:
    place(item, x, 103.2)
    x += item['width']
underline(title, 3.0, .96)

# 「費檢驗（查）…刪除等權利。」整段接續重排，行距與左右緣維持原稿。
body = read_rows(214, 503)
row_ys = sorted({item['y'] for item in body})
remove_text(body, 2)
left = body[0]['x']
rows, row, x = [], [], left
for item in body:
    needed = item['width'] if item['char'] not in NO_START else item['size'] / 2
    if row and x + needed > RIGHT:
        carry = []
        while item['char'] in NO_START and not carry or row[-1]['char'] in NO_END:
            carry.insert(0, row.pop())
        rows.append(row)
        row, x = carry, left + sum(c['width'] for c in carry)
    row.append(item)
    x += item['width']
rows.append(row)
assert len(rows) <= len(row_ys)
for i, row in enumerate(rows):
    used = sum(item['width'] for item in row[:-1]) + (row[-1]['size'] / 2 if row[-1]['char'] in NO_START else row[-1]['width'])
    gap = (RIGHT - left - used) / (len(row) - 1) if i < len(rows) - 1 else 0
    assert 0 <= gap < 1, (i, gap)
    x = left
    for item in row:
        item['width'] += gap
        place(item, x, row_ys[i])
        x += item['width']
underline(body, 2.4, .72)
print('\n'.join(''.join(item['char'] for item in row) for row in rows))
ET.ElementTree(svg).write('public/forms/labor-upload-template.svg', encoding='utf-8')

def moved_to(x, y):
    """原稿座標 → 重排後座標；套印值與勾選框跟著底稿字形移動。"""
    return tuple(round(v, 2) for v in positions[round(y, 1), round(x, 1)])

texts = []
def bind(key, x, y, width):
    texts.append(dict(key=key, x=x, y=y, width=width))
bind('profile.name', 118.1, 142.22, 83.9)
bind('hospital.name', 230.1, 142.22, 139.9)
for suffix, x, width in [('Y', 118.1, 20.9), ('M', 153.0, 21.0), ('D', 188.1, 21.0)]:
    bind('labor.uploadFrom'+suffix, x, 178.22, width)
bind('labor.uploadYears', 331.8, 178.22, 20.8)
bind('labor.uploadUseYears', *moved_to(342.1, 286.25), 20.9)
bind('hospital.name', 90.02, 567.67, 140.0)
for suffix, x in [('Y', 349.2), ('M', 384.1), ('D', 419.1)]:
    bind('profile.birth'+suffix, x, 623.71, 20.9)
bind('profile.idNo', 322.0, 651.70, 178.0)
bind('labor.uploadRepresentativeName', 322.0, 679.78, 65.0)
bind('labor.uploadRepresentativeIdNo', 322.0, 707.74, 178.0)
for suffix, x, width in [('Y', 266.0, 56.0), ('M', 343.0, 42.0), ('D', 406.0, 42.0)]:
    bind('labor.uploadSigned'+suffix, x, 763.78, width)
checks = [
    dict(key='labor.uploadYearsMode', value='seven', x=258.2, y=178.22),
    dict(key='labor.uploadYearsMode', value='custom', x=317.7, y=178.22),
    dict(key='labor.uploadUseMode', value='permanent', **dict(zip('xy', moved_to(272.1, 286.25)))),
    dict(key='labor.uploadUseMode', value='custom', **dict(zip('xy', moved_to(328.0, 286.25)))),
    dict(key='labor.uploadCloud', value='1', **dict(zip('xy', moved_to(468.2, 322.25)))),
]
output = '// 由 scripts/generate-labor-upload-template.py 產生；座標依原始 PDF，移除「、藥品、醫材」後重排的段落同步位移。\n'
output += 'export const LABOR_UPLOAD_PRINT_TEXT = ' + json.dumps(texts, ensure_ascii=False, indent=2) + ' as const;\n'
output += 'export const LABOR_UPLOAD_PRINT_CHECKS = ' + json.dumps(checks, ensure_ascii=False, indent=2) + ' as const;\n'
Path('src/forms/labor/upload-print-layout.ts').write_text(output, encoding='utf-8')
print(f'Generated template, {len(texts)} text fields and {len(checks)} checkboxes.')
