import { MedicalRecordNo, type PrintData } from '@/components/forms/print-kit';
import { HOSPITAL_NAME } from '@/lib/forms/hospital';
import { LABOR_PRINT_CHECKS, LABOR_PRINT_TEXT } from './print-layout';
import { LaborUploadPrint } from './upload-print';

const LABOR_PRINT_TITLE = '勞工一般體格及健康檢查紀錄';

/** 院名斜 45 度重複排列的粗體浮水印座標（以頁面中心旋轉，涵蓋整張 A4）。 */
const WORDMARK_STEP_X = 200;
const WORDMARK_STEP_Y = 120;
const WORDMARKS = Array.from({ length: 9 }, (_, row) => row - 4).flatMap((row) =>
  Array.from({ length: 7 }, (_, column) => column - 3).map((column) => ({
    x: 298 + column * WORDMARK_STEP_X + (row % 2 === 0 ? 0 : WORDMARK_STEP_X / 2),
    y: 421 + row * WORDMARK_STEP_Y,
  })),
);

/**
 * 底稿與套印值整體等比放大，讓所有字級一起變大、邊界縮小，仍維持一張 A4。
 * 底稿座標中內容範圍約為 x 34.9～510.3（含主標題）、y 48～751；放大後水平置中，
 * 主標題字頂落在右上角病歷號下方，底部保留約 7.6mm 避開印表機不可列印邊緣。
 */
const SHEET_SCALE = 1.12;
const SHEET_CENTER_X = 272.6;
const SHEET_TOP = 48;
const PAGE_SHEET_TOP = 33;
const SHEET_STYLE = {
  left: `${(298 - SHEET_SCALE * SHEET_CENTER_X) / 596 * 100}%`,
  top: `${(PAGE_SHEET_TOP - SHEET_SCALE * SHEET_TOP) / 842 * 100}%`,
  width: `${SHEET_SCALE * 100}%`,
  height: `${SHEET_SCALE * 100}%`,
};
const VALUE_FONT_SIZE = 11;

/** 依 A4 向量底稿的重排座標套印；病歷號只印在紀錄頁右上角，資料上傳同意書頁不加。 */
export function LaborPrint({ data, blank = false }: { data: PrintData; blank?: boolean }) {
  return <div className="ps ps--labor">
    <section className="ps-page" aria-label={`${LABOR_PRINT_TITLE}（${HOSPITAL_NAME}）`}>
      <svg className="labor-print-wordmark" viewBox="0 0 596 842" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g transform="rotate(-45 298 421)" textAnchor="middle" fontSize="20" fontWeight="700" letterSpacing="2">
          {WORDMARKS.map(({ x, y }) => <text key={`${x}-${y}`} x={x} y={y}>{HOSPITAL_NAME}</text>)}
        </g>
      </svg>
      <img className="labor-print-watermark" src="/brand/hospital-mark.svg" alt="" />
      <MedicalRecordNo data={data} formId="labor" />
      <div className="labor-print-sheet" style={SHEET_STYLE}>
        <img className="labor-print-template" src="/forms/labor-template.svg" alt={`${LABOR_PRINT_TITLE}表格`} />
        <svg className="labor-print-values" viewBox="0 0 596 842" xmlns="http://www.w3.org/2000/svg" aria-label="標題與填寫內容">
          <g className="labor-print-heading" textAnchor="middle">
            <text x={SHEET_CENTER_X} y="70" fontSize="23.5" textLength="317.5">{LABOR_PRINT_TITLE}</text>
          </g>
          {LABOR_PRINT_TEXT.map(({ key, x, y, width }) => {
            const value = data[key];
            if (typeof value !== 'string' || !value) return null;
            const estimated = Array.from(value).reduce((n, c) => n + (/^[0-9 .\-/]$/.test(c) ? .54 : 1) * VALUE_FONT_SIZE, 0);
            return <text key={key} x={key === 'profile.name' ? x + 2 : x + width / 2} y={y - .6} textAnchor={key === 'profile.name' ? 'start' : 'middle'} fontSize={VALUE_FONT_SIZE}
              textLength={estimated > width - 2 ? width - 2 : undefined} lengthAdjust="spacingAndGlyphs">{value}</text>;
          })}
          {LABOR_PRINT_CHECKS.map(({ key, value, x, y }) => {
            const selected = Array.isArray(data[key]) ? data[key].includes(value) : data[key] === value;
            return selected ? <path key={`${key}-${value}`} d={`M${x + .8},${y - 3.8}l1.8,2.3l4,-5.5`} fill="none" stroke="#000" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" /> : null;
          })}
        </svg>
      </div>
    </section>
    <LaborUploadPrint data={data} blank={blank} />
  </div>;
}
