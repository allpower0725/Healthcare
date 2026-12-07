# 從已核對的原始 PDF 產生底稿（文字改用系統標楷體、框線與勾選框保留向量）及套印座標；不修改來源 PDF。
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

# 底稿文字改以系統標楷體繪製；勾選框與底線保留原字形，套印座標不受影響。
kai_font = "DFKai-SB, BiauKai, 標楷體, 'TW-Kai', 'Kaiti TC', STKaiti, KaiTi, serif"
kept_glyphs = {'□', '_'}
blank_glyphs = {' ', '​'}
fullwidth_marks = set('，、。；：！？（）「」『』【】〔〕')
# 原稿以粗體字形繪製、不帶字元資料的標題：原座標列 → (文字, 字級)。
label_rows = {
    111.0: ('基本資料', 12), 241.0: ('二、作業經歷', 12), 342.4: ('三、檢查時期（原因）：', 12),
    372.3: ('四、既往病史', 12), 429.8: ('□以上皆無', 11), 459.4: ('五、生活習慣', 12),
    649.2: ('六、自覺症狀：', 12), 692.4: ('□以上皆無', 11),
}
# 只有「一、基本資料」至「六、自覺症狀」等大項標題用粗體；「以上皆無」選項與其他內文不用粗體。
heading_rows = {111.0, 241.0, 342.4, 372.3, 459.4, 649.2}
row_labels = {}
for label_row, (label, size) in label_rows.items():
    row_glyphs = sorted((glyph for glyph in glyphs if glyph.tag == svg_ns + 'path' and glyph.get('data-text') is None
                         and round(glyph_position(glyph)[2], 1) == label_row), key=lambda glyph: glyph_position(glyph)[1])
    assert len(row_glyphs) == len(label), (label_row, len(row_glyphs), label)
    for glyph, char in zip(row_glyphs, label):
        row_labels[id(glyph)] = (char, size)

one = next(glyph for glyph in glyphs if glyph.get('data-text') == '一')
box = next(glyph for glyph in glyphs if glyph.get('data-text') == '□')
svg[:] = [defs]
kai_chars = []
drawn_glyphs = {}
for glyph in glyphs:
    matrix, x, y = glyph_position(glyph)
    row = round(y, 1)
    row_label = row_labels.get(id(glyph))
    if row < 111:
        continue  # 列印元件會繪製新的主標題。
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
    char, size = row_label if row_label else (glyph.get('data-text'), float(matrix[0]))
    # 「一、」原為一般字形，與「基本資料」同列為標題。
    weight = '700' if row == 111 or (row_label and row in heading_rows) else None
    if row_label and char == '□':
        glyph = ET.Element(box.tag, box.attrib)  # 「以上皆無」的粗框改用與其他選項相同的勾選框。
        matrix = ('11', '0', '0', '-11')
    if char in blank_glyphs:
        continue  # 空白字形沒有筆畫。
    if char is not None and char not in kept_glyphs:
        kai_chars.append((round(new_y, 3), size, weight, new_x, char))
        continue
    move_glyph(glyph, matrix, new_x, new_y)
    svg.append(glyph)
    drawn_glyphs.setdefault(round(new_y, 3), []).append(new_x)

# 每列依原字元座標逐字定位；標楷體的全形標點置中於字身，原稿較窄的字距須左移，讓標點落在兩字之間。
occupied = {}
for y, _, _, x, _ in kai_chars:
    occupied.setdefault(y, []).append(x)
for y, xs in drawn_glyphs.items():
    occupied.setdefault(y, []).extend(xs)
kai_rows = {}
for y, size, weight, x, char in kai_chars:
    following = [other for other in occupied[y] if other > x + edge_tolerance]
    advance = min(following) - x if following else size
    if char in fullwidth_marks and advance < size * .9:
        x -= (size - advance) / 2
    kai_rows.setdefault((y, size, weight or ''), []).append((x, char))
kai_text = ET.SubElement(svg, svg_ns + 'g', {'font-family': kai_font, 'fill': '#000000'})
for (y, size, weight), chars in sorted(kai_rows.items()):
    chars.sort()
    attrs = {'x': ' '.join(f'{x:.3f}' for x, _ in chars), 'y': f'{y:.3f}', 'font-size': f'{size:g}'}
    if weight:
        attrs['font-weight'] = weight
    ET.SubElement(kai_text, svg_ns + 'text', attrs).text = ''.join(char for _, char in chars)

# 只保留仍被勾選框與底線引用的原字形。
xlink_href = '{http://www.w3.org/1999/xlink}href'
used_glyphs = {element.get(xlink_href, '')[1:] for element in svg.iter(svg_ns + 'use')}
for glyph_def in list(defs):
    if glyph_def.get('id', '').startswith('font_') and glyph_def.get('id') not in used_glyphs:
        defs.remove(glyph_def)

sleep_label_x, sleep_y = layout_position(82.317, 617.95938)
sleep_suffix_x, _ = layout_position(342.315, 617.95938)
ET.SubElement(kai_text, svg_ns + 'text', {
    'x': f'{sleep_label_x:.3f}', 'y': f'{sleep_y:.3f}', 'font-size': '11',
    'textLength': '227', 'lengthAdjust': 'spacingAndGlyphs',
}).text = '請問您於工作日期間，平均每天睡眠時間為：'
ET.SubElement(kai_text, svg_ns + 'text', {
    'x': f'{sleep_suffix_x:.3f}', 'y': f'{sleep_y:.3f}', 'font-size': '11',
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

ET.ElementTree(svg).write(out, encoding='utf-8', xml_declaration=True)
ts = '// 依原 PDF 字元座標重排（單位 pt，原稿 596×842）；與 labor-template.svg 同步產生。\n'
ts += 'export const LABOR_PRINT_TEXT = '+json.dumps(texts,ensure_ascii=False,indent=2)+' as const;\n'
ts += 'export const LABOR_PRINT_CHECKS = '+json.dumps(checks,ensure_ascii=False,indent=2)+' as const;\n'
pathlib.Path('src/forms/labor/print-layout.ts').write_text(ts,encoding='utf-8')
print('SVG bytes:',out.stat().st_size,'text fields:',len(texts),'checkboxes:',len(checks))
