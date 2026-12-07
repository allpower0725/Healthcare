# 從已核對的原始 PDF 產生向量底稿及套印座標；不修改來源 PDF。
# 依賴：PyMuPDF==1.26.7。從專案根目錄執行本檔。
import sys, pathlib, json, xml.etree.ElementTree as ET
sys.path.insert(0, str(pathlib.Path('.local/python').resolve()))
import pymupdf
source = pathlib.Path('預防保健表單電子檔/勞工健康檢查.pdf')
pathlib.Path('.local/design-preview').mkdir(parents=True, exist_ok=True)
page = pymupdf.open(source)[0]
svg = ET.fromstring(page.get_svg_image(text_as_path=True))
removed = 0
for parent in svg.iter():
    for child in list(parent):
        if child.get('stroke', '').lower() in ('#ff0000', 'red'):
            parent.remove(child)
            removed += 1
assert removed == 4, f'Expected four edges of the red guide rectangle, got {removed}'
out = pathlib.Path('public/forms/labor-template.svg')
ET.register_namespace('', 'http://www.w3.org/2000/svg')
ET.register_namespace('xlink', 'http://www.w3.org/1999/xlink')
spans = []
for block in page.get_text('dict')['blocks']:
    for line in block.get('lines', []):
        for span in line['spans']:
            spans.append({'text': span['text'], 'box': span['bbox'], 'origin': span['origin'], 'size': span['size']})
pathlib.Path('.local/design-preview/labor-text.json').write_text(json.dumps(spans, ensure_ascii=False, indent=2), encoding='utf-8')
lines = []
for block in page.get_text('rawdict')['blocks']:
    for line in block.get('lines', []):
        chars = [c for span in line['spans'] for c in span['chars']]
        if chars:
            lines.append(chars)
def chars_at(y):
    return [c for line in lines for c in line if abs(c['origin'][1] - y) < .4]
def blanks(y):
    groups = []
    current = []
    for c in chars_at(y):
        if c['c'] == '_':
            current.append(c)
        elif current:
            groups.append(current)
            current = []
    if current: groups.append(current)
    return [(g[0]['bbox'][0], g[-1]['bbox'][2] - g[0]['bbox'][0]) for g in groups]
texts = []
checks = []
def bind_blanks(y, keys):
    groups = blanks(y)
    assert len(groups) == len(keys), (y, len(groups), keys)
    for key, (x, width) in zip(keys, groups):
        texts.append(dict(key=key, x=round(x,3), y=y, width=round(width,3)))
def bind_checks(y, key, values):
    boxes = [c for c in chars_at(y) if c['c'] == '□']
    assert len(boxes) == len(values), (y, len(boxes), values)
    for value,c in zip(values,boxes):
        if isinstance(value,tuple): check_key,value=value
        else: check_key=key
        checks.append(dict(key=check_key, value=value, x=round(c['origin'][0],3), y=y))
texts.append(dict(key='profile.name',x=112,y=125.6,width=83))
bind_checks(139.9,'profile.sex',['M','F'])
bind_blanks(154.2,['profile.idNo'])
for y,prefix in [(168.5,'profile.birth'),(182.8,'labor.hired'),(197.1,'labor.exam')]:
    bind_blanks(y,[prefix+s for s in ['Y','M','D']])
bind_blanks(211.4,['labor.company'])
for y,prefix in [(255.6,'labor.previous'),(269.9,'labor.current')]:
    texts.append(dict(key=prefix+'Title',x=151,y=y,width=36))
    bind_checks(y,prefix+'Has',['N'])
    bind_blanks(y,[prefix+s for s in ['StartY','StartM','EndY','EndM','Years','Months']])
bind_checks(284.2,'labor.shift',[
    'Y',('labor.shiftType','two'),('labor.shiftType','three'),('labor.shiftType','four'),('labor.shiftType','other'),'N'])
bind_blanks(284.2,['labor.shiftOther'])
bind_blanks(298.5,['labor.hours1m'])
bind_blanks(312.8,['labor.hours6m'])
bind_checks(342.4,'labor.reason',['new','periodic'])
bind_checks(401.2,'labor.diseases',['hypertension','diabetes','heart','cancer','cataract','stroke','epilepsy','asthma','copd'])
bind_blanks(401.2,['labor.cancerDetail'])
bind_checks(415.5,'labor.diseases',['tuberculosis','kidney','liver','anemia','ear','hearing','thyroid','ulcer'])
bind_checks(429.8,'labor.diseases',['reflux','fracture','surgery','other','none'])
bind_blanks(429.8,['labor.fractureDetail','labor.surgeryDetail','labor.otherDetail'])
for daily,quit,prefix in [(488.3,502.6,'labor.smoke'),(531.2,545.5,'labor.betel'),(574.1,588.4,'labor.drink')]:
    bind_checks(daily,prefix,['never','daily'])
    bind_checks(quit,prefix,['occasional','quit'])
    bind_blanks(daily,[prefix+'Amount',prefix+'Years'] if prefix != 'labor.drink' else [prefix+'Amount','labor.drinkType','labor.drinkBottles'])
    bind_blanks(quit,[prefix+'QuitY',prefix+'QuitM'])
bind_blanks(618.0,['labor.sleep'])
bind_checks(663.8,'labor.symptoms',['cough','sputum','breath','chest','palpitations','dizziness','headache','tinnitus','fatigue','nausea','abdomen'])
bind_checks(678.1,'labor.symptoms',['constipation','diarrhea','bloodyStool','upperBack','lowerBack','numbness','joint','urinary','frequency'])
bind_checks(692.4,'labor.symptoms',['weakness','weightLoss','other','none'])
bind_blanks(692.4,['labor.symptomOther'])

# 同一套座標變換同時移動底稿字形、底線及套印值，避免重排後錯位。
svg_ns = '{http://www.w3.org/2000/svg}'
right_column_rows = (182.8, 197.1, 211.4)
job_rows = (255.6, 269.9)
job_date_start = 192.379
job_label_x = 82.317 - 36  # 「曾經從事」「目前從事」及「過去1個月」的正文起點。
job_continuation_starts = {284.2: 79.258, 312.8: 79.258}
disease_detail_row = 429.8
other_disease_start = next(check['x'] for check in checks
                           if check['key'] == 'labor.diseases' and check['value'] == 'other')
sleep_row = 618.0
line_height = 14.3
widen_factor = 5
habit_right_x = 135
habit_right_starts = {check['y']: check['x'] for check in checks
                      if check['value'] in ('daily', 'quit')}
note_body_x = 84.484  # 項次後的正文起點，換行時使用相同縮排。
note_starts = {738.3: 100.15, 752.6: 70.9, 766.9: 70.9, 781.2: 96.4}
# PDF 的字元框與 SVG 的字形原點可能相差幾個千分點。
edge_tolerance = .01
wider_keys = {
    'labor.previousTitle', 'labor.currentTitle', 'labor.shiftOther',
    'labor.cancerDetail', 'labor.fractureDetail', 'labor.surgeryDetail', 'labor.otherDetail',
    'labor.symptomOther',
}
wider_rows = {}
for field in texts:
    if field['key'] in wider_keys:
        wider_rows.setdefault(field['y'], []).append(field.copy())

def layout_position(x, y):
    row = round(y, 1)
    if row in right_column_rows:
        return x - 36 + 255, y - 18 - 57.2

    # 工作日期各另起一行，其他慢性病與以上皆無移至病史的下一行。
    added_lines = sum(row > previous for previous in (*job_rows, disease_detail_row))
    if row >= sleep_row:
        added_lines -= 1  # 合併睡眠題前的空白列。
    new_y = y - 18 - (42.9 if row > 211.4 else 0) + line_height * added_lines
    if row in job_rows and x >= job_date_start - edge_tolerance:
        return x - job_date_start + job_label_x, new_y + line_height

    line_start = 0
    new_x = x - 36
    if row in job_continuation_starts:
        new_x = x - job_continuation_starts[row] + job_label_x
    if row == disease_detail_row and x >= other_disease_start - edge_tolerance:
        line_start = other_disease_start
        new_x = x - line_start + 37.15
        new_y += line_height
    if row in habit_right_starts and x >= habit_right_starts[row] - edge_tolerance:
        new_x = x - habit_right_starts[row] + habit_right_x
    if row in note_starts and x >= note_starts[row] - edge_tolerance:
        new_x += note_body_x - note_starts[row]
    extra = sum((widen_factor - 1) * blank['width'] for blank in wider_rows.get(row, [])
                if blank['x'] >= line_start and x >= blank['x'] + blank['width'] - edge_tolerance)
    return new_x + extra, new_y

def glyph_position(glyph):
    transform = glyph.attrib['transform']
    assert transform.startswith('matrix(') and transform.endswith(')'), transform
    a, b, c, d, x, y = transform[7:-1].split(',')
    return (a, b, c, d), float(x), float(y)

def move_glyph(glyph, matrix, x, y):
    glyph.set('transform', f'matrix({",".join(matrix)},{x:.4f},{y:.4f})')

# 原稿字形改為真正的標楷體文字（逐字放在原字元原點，避免字寬差異累積位移）；
# 底線「_」與勾選框「□」保留原向量，讓套印值與勾選記號仍對齊原框線。
KAI = "'DFKai-SB', 'BiauKai', '標楷體', 'TW-Kai', 'Kaiti TC', 'STKaiti', 'KaiTi', serif"
KEEP_VECTOR = {'_', '□'}
# 原稿以 Type3 字形（Unnamed-T3）畫出粗體的段落標題與「□以上皆無」；SVG 中是沒有 data-text 的路徑，
# 依字元原點對回 PDF 文字。
bold_chars = [
    (c['origin'], c['c'], span['size'])
    for block in page.get_text('rawdict')['blocks'] for line in block.get('lines', [])
    for span in line['spans'] if span['font'] == 'Unnamed-T3' for c in span['chars']
]

def bold_char_at(x, y):
    found = [(char, size) for (cx, cy), char, size in bold_chars if abs(cx - x) < .1 and abs(cy - y) < .1]
    assert len(found) == 1, (x, y, found)
    return found[0]

def emit_glyph(glyph, matrix, x, y, source_x, source_y):
    char, size, bold = glyph.get('data-text'), matrix[0], False
    if char is None:
        char, size = bold_char_at(source_x, source_y)
        size, bold = f'{size:g}', True
    if not char.strip():
        return
    if char in KEEP_VECTOR:
        move_glyph(glyph, matrix, x, y)
        svg.append(glyph)
        return
    attrs = {'x': f'{x:.3f}', 'y': f'{y:.3f}', 'font-size': size}
    if bold:
        attrs['font-weight'] = '700'
    ET.SubElement(svg, svg_ns + 'text', attrs).text = char

# 去掉原標誌圖片與白色底層，讓院徽浮水印可以畫在文字的正下方。
# 原 PDF 的裁切框以舊的欄位邊界為準，重排後移除該裁切。
defs, background, logo, *content = list(svg)
assert background.get('fill') == '#ffffff'
assert any(element.tag == svg_ns + 'image' for element in logo.iter())
glyphs = []
for element in content:
    if element.tag != svg_ns + 'g':
        glyphs.append(element)
    elif element.get('clip-path') == 'url(#clip_4)':
        glyphs.extend(element)
    else:
        # 兩條原工作名稱底線在這個裁切群組內，改用重排後的長底線。
        assert element.get('clip-path') == 'url(#clip_9)' and len(element) == 2

one = next(glyph for glyph in glyphs if glyph.get('data-text') == '一')
svg[:] = [defs]
for glyph in glyphs:
    matrix, x, y = glyph_position(glyph)
    row = round(y, 1)
    if row < 111:
        continue  # 列印元件會繪製新的主標題與院名副標。
    if row == 602.7 or (row == sleep_row and x >= 82.3):
        continue  # 睡眠題保留原編號，題文與底線重新繪製。
    if row in job_rows and 184.9 <= x < job_date_start - edge_tolerance:
        continue  # 日期改到下一行，不印原先的逗號。
    if glyph.get('data-text') == '_' and any(
        blank['x'] - edge_tolerance <= x < blank['x'] + blank['width'] - edge_tolerance
        for blank in wider_rows.get(row, [])
    ):
        continue
    if row == 111 and glyph.get('data-text') == '1':
        glyph = ET.Element(one.tag, one.attrib)
        matrix = ('12', '0', '0', '-12')
    elif row == 111 and glyph.get('data-text') == '、':
        x += 5.3
    new_x, new_y = layout_position(x, y)
    emit_glyph(glyph, matrix, new_x, new_y, *glyph_position(glyph)[1:])

sleep_label_x, sleep_y = layout_position(82.317, 617.95938)
sleep_suffix_x, _ = layout_position(342.315, 617.95938)
sleep_font = {'font-size': '11', 'font-weight': '700'}
ET.SubElement(svg, svg_ns + 'text', {
    **sleep_font, 'x': f'{sleep_label_x:.3f}', 'y': f'{sleep_y:.3f}',
    'textLength': '227', 'lengthAdjust': 'spacingAndGlyphs',
}).text = '請問您於工作日期間，平均每天睡眠時間為：'
ET.SubElement(svg, svg_ns + 'text', {
    **sleep_font, 'x': f'{sleep_suffix_x:.3f}', 'y': f'{sleep_y:.3f}',
}).text = '小時。'

for field in texts:
    x, y = layout_position(field['x'], field['y'])
    field.update(x=round(x, 3), y=round(y, 3))
    if field['key'] in wider_keys:
        field['width'] = round(field['width'] * widen_factor, 3)
    if field['key'] in wider_keys or field['key'] in ('profile.name', 'labor.sleep'):
        ET.SubElement(svg, svg_ns + 'line', {
            'x1': str(field['x']), 'x2': str(round(field['x'] + field['width'], 3)),
            'y1': str(round(field['y'] + 1.25, 3)), 'y2': str(round(field['y'] + 1.25, 3)),
            'stroke': '#000000', 'stroke-width': '.65',
        })
for check in checks:
    x, y = layout_position(check['x'], check['y'])
    check.update(x=round(x, 3), y=round(y, 3))

# 原稿的全形標點（如「（」「：」）是比例寬度；標楷體為全形寬，會壓到下一字。
# 同一列中，字距小於字級的全形字以 textLength 壓縮到原本的字寬。
def char_box(el):
    if el.tag == svg_ns + 'text':
        return float(el.get('x')), float(el.get('y'))
    _, x, y = glyph_position(el)
    return x, y
rows = {}
for el in svg:
    if el.tag in (svg_ns + 'text', svg_ns + 'use') and (el.tag == svg_ns + 'use' or len(el.text or '') == 1):
        x, y = char_box(el)
        rows.setdefault(round(y, 1), []).append((x, el))
for row in rows.values():
    row.sort(key=lambda item: item[0])
    for (x, el), (next_x, _) in zip(row, row[1:]):
        if el.tag != svg_ns + 'text' or ord(el.text) < 0x2000:
            continue
        advance = next_x - x
        if 0 < advance < float(el.get('font-size')) * .95:
            el.set('textLength', f'{advance:.3f}')
            el.set('lengthAdjust', 'spacingAndGlyphs')

# 只留仍被引用的向量字形，並在根節點指定標楷體（SVG 以 <img> 載入，只能使用系統字型）。
used = {el.get('{http://www.w3.org/1999/xlink}href', '')[1:] for el in svg.iter(svg_ns + 'use')}
defs[:] = [d for d in defs if d.get('id') in used or d.tag != svg_ns + 'path']
svg.set('font-family', KAI)
ET.ElementTree(svg).write(out, encoding='utf-8', xml_declaration=True)
ts = '// 依原 PDF 字元座標重排（單位 pt，原稿 596×842）；與 labor-template.svg 同步產生。\n'
ts += 'export const LABOR_PRINT_TEXT = '+json.dumps(texts,ensure_ascii=False,indent=2)+' as const;\n'
ts += 'export const LABOR_PRINT_CHECKS = '+json.dumps(checks,ensure_ascii=False,indent=2)+' as const;\n'
pathlib.Path('src/forms/labor/print-layout.ts').write_text(ts,encoding='utf-8')
print('SVG bytes:',out.stat().st_size,'text fields:',len(texts),'checkboxes:',len(checks))
