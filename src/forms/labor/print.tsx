import type { PrintData } from '@/components/forms/print-kit';
import { HOSPITAL_NAME } from '@/lib/forms/hospital';
import { LABOR_PRINT_CHECKS, LABOR_PRINT_TEXT } from './print-layout';
import { LaborUploadPrint } from './upload-print';

const LABOR_PRINT_TITLE = '勞工一般體格及健康檢查紀錄';

/** 斜 45 度、錯落排列的院名浮水印（座標同原稿 596×842）。 */
const WATERMARK_SPOTS = Array.from({ length: 5 }, (_, row) =>
  Array.from({ length: row % 2 ? 2 : 3 }, (_, col) => ({ x: (row % 2 ? 208 : 118) + col * 180, y: 140 + row * 160 })),
).flat();

function LaborNameWatermark() {
  return <svg className="labor-print-name-watermark" viewBox="0 0 596 842" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    {WATERMARK_SPOTS.map(({ x, y }) => <text key={`${x}-${y}`} x={x} y={y} transform={`rotate(-45 ${x} ${y})`}>{HOSPITAL_NAME}</text>)}
  </svg>;
}

/** 依 A4 向量底稿的重排座標套印。 */
export function LaborPrint({ data }: { data: PrintData }) {
  return <div className="ps ps--labor">
    <section className="ps-page" aria-label={LABOR_PRINT_TITLE}>
      <img className="labor-print-watermark" src="/brand/hospital-mark.svg" alt="" />
      <LaborNameWatermark />
      <img className="labor-print-template" src="/forms/labor-template.svg" alt={`${LABOR_PRINT_TITLE}表格`} />
      <svg className="labor-print-values" viewBox="0 0 596 842" xmlns="http://www.w3.org/2000/svg" aria-label="標題與填寫內容">
        <g className="labor-print-heading" textAnchor="middle">
          <text x="298" y="48" fontSize="23.5" textLength="317.5">{LABOR_PRINT_TITLE}</text>
        </g>
        {LABOR_PRINT_TEXT.map(({ key, x, y, width }) => {
          const value = data[key];
          if (typeof value !== 'string' || !value) return null;
          const estimated = Array.from(value).reduce((n, c) => n + (/^[0-9 .\-/]$/.test(c) ? 5.7 : 10.5), 0);
          return <text key={key} x={key === 'profile.name' ? x + 2 : x + width / 2} y={y - .6} textAnchor={key === 'profile.name' ? 'start' : 'middle'} fontSize="10.5"
            textLength={estimated > width - 2 ? width - 2 : undefined} lengthAdjust="spacingAndGlyphs">{value}</text>;
        })}
        {LABOR_PRINT_CHECKS.map(({ key, value, x, y }) => {
          const selected = Array.isArray(data[key]) ? data[key].includes(value) : data[key] === value;
          return selected ? <path key={`${key}-${value}`} d={`M${x + .8},${y - 3.8}l1.8,2.3l4,-5.5`} fill="none" stroke="#000" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" /> : null;
        })}
      </svg>
    </section>
    <LaborUploadPrint data={data} />
  </div>;
}
