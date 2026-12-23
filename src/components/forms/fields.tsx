'use client';

import { type ReactNode, useId, useRef } from 'react';
import type { Condition } from '@/lib/forms/engine';
import { clampDay, clampMonth, codeOf, normalizeIntegerInput, todayRoc } from '@/lib/forms/format';
import type { Option } from '@/lib/forms/profile';
import { TW_COUNTIES, TW_DISTRICTS } from '@/lib/forms/tw-districts';
import { useFormContext, useText } from './context';

/** 欄位外框：標題、說明、錯誤訊息；離開欄位時驗證（單選、簽名不在此時驗證） */
export function Field(props: {
  /** 驗證規則 id，也是捲動定位用的 id */
  rule?: string;
  label?: ReactNode;
  /** 標題是 <label for> 時填入對應的 input id */
  htmlFor?: string;
  hint?: ReactNode;
  role?: 'group' | 'radiogroup';
  className?: string;
  validateOnBlur?: boolean;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const { errors, validate } = useFormContext();
  const labelId = useId();
  const error = props.rule ? errors[props.rule] : undefined;
  const label = props.label ? (
    props.htmlFor ? (
      <label className="field__label" htmlFor={props.htmlFor}>
        {props.label}
      </label>
    ) : (
      <span className="field__label" id={labelId}>
        {props.label}
      </span>
    )
  ) : null;

  return (
    <div
      className={`field${props.className ? ` ${props.className}` : ''}${error ? ' is-invalid' : ''}`}
      id={props.rule ? `field-${props.rule}` : undefined}
      role={props.role}
      aria-labelledby={props.role && props.label && !props.htmlFor ? labelId : undefined}
      onBlur={(e) => {
        if (!props.rule || props.validateOnBlur === false) return;
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        validate(props.rule);
      }}
    >
      {props.aside ? (
        <div className="field__row">
          {label}
          {props.aside}
        </div>
      ) : (
        label
      )}
      {props.children}
      {props.hint && <p className="field__hint">{props.hint}</p>}
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** 條件成立才顯示（隱藏時保留已填的值，送出時由伺服器清掉） */
export function ShowIf({ when, children }: { when: Condition; children: ReactNode }) {
  const { holds } = useFormContext();
  return holds(when) ? <>{children}</> : null;
}

type TextInputProps = {
  name: string;
  id?: string;
  maxLength: number;
  digits?: boolean;
  /** 整數輸入的既有上限，與 digits 一起使用。 */
  maxValue?: number;
  /** 只留數字與小數點 */
  decimal?: boolean;
  uppercase?: boolean;
  /** 離開欄位時去掉結尾的單位字（例：民眾多打了「號」） */
  stripSuffix?: string;
  className?: string;
  placeholder?: string;
  inputMode?: 'numeric' | 'decimal' | 'tel' | 'email' | 'text';
  type?: 'text' | 'tel' | 'email';
  autoComplete?: string;
  ariaLabel?: string;
  ariaDescribedBy?: string;
  readOnly?: boolean;
  style?: React.CSSProperties;
};

export function TextInput(props: TextInputProps) {
  const { set, readOnly } = useFormContext();
  const value = useText(props.name);
  const composing = useRef(false);

  const normalize = (raw: string) => {
    let v = raw;
    if (props.digits) v = normalizeIntegerInput(v, props.maxLength, props.maxValue);
    if (props.decimal) v = v.replace(/[^\d.]/g, '');
    if (props.uppercase) v = v.toUpperCase().replace(/\s+/g, '');
    return v;
  };

  return (
    <input
      className={`input${props.className ? ` ${props.className}` : ''}`}
      id={props.id}
      name={props.name}
      type={props.type ?? 'text'}
      value={value}
      maxLength={props.maxLength}
      inputMode={props.inputMode ?? (props.digits ? 'numeric' : props.decimal ? 'decimal' : undefined)}
      placeholder={props.placeholder}
      autoComplete={props.autoComplete ?? 'off'}
      aria-label={props.ariaLabel}
      aria-describedby={props.ariaDescribedBy}
      disabled={readOnly}
      readOnly={props.readOnly}
      style={props.style}
      enterKeyHint="next"
      onCompositionStart={() => (composing.current = true)}
      onCompositionEnd={(e) => {
        composing.current = false;
        set(props.name, normalize(e.currentTarget.value));
      }}
      onChange={(e) => set(props.name, composing.current ? e.target.value : normalize(e.target.value))}
      onBlur={(e) => {
        let v = normalize(e.target.value.trim());
        if (props.stripSuffix && v.endsWith(props.stripSuffix)) v = v.slice(0, -props.stripSuffix.length).trim();
        if (v !== value) set(props.name, v);
      }}
    />
  );
}

/** 輸入框與單位視為一組，窄螢幕換行時不拆開。 */
function DatePart({ unit, year = false, children }: { unit: string; year?: boolean; children: ReactNode }) {
  return <span className={`date-part${year ? ' date-part--year' : ''}`}>
    {children}<span className="rocdate__unit">{unit}</span>
  </span>;
}

/** 民國日期、年月或原表僅有的月日；共用位數、月份及當月天數檢查。 */
export function RocDateInputs({ prefix, label, precision = 'day', leadingLabel, identityLocked }: {
  prefix: string;
  label: string;
  precision?: 'day' | 'month' | 'monthday';
  leadingLabel?: string;
  identityLocked?: boolean;
}) {
  const month = useRef<HTMLInputElement>(null);
  const day = useRef<HTMLInputElement>(null);
  const { set, readOnly } = useFormContext();
  const y = useText(`${prefix}Y`);
  const m = useText(`${prefix}M`);
  const d = useText(`${prefix}D`);

  const hasYear = precision !== 'monthday';
  const hasDay = precision !== 'month';
  const part = (key: string, value: string, max: number, aria: string, next?: React.RefObject<HTMLInputElement | null>, full?: (v: string) => boolean) => (
    <DatePart unit={key === 'Y' ? '年' : key === 'M' ? '月' : '日'} year={key === 'Y'}>
    <input
      ref={key === 'M' ? month : key === 'D' ? day : undefined}
      className="input"
      name={`${prefix}${key}`}
      value={value}
      inputMode="numeric"
      maxLength={max}
      autoComplete="off"
      enterKeyHint="next"
      aria-label={aria}
      disabled={readOnly}
      readOnly={identityLocked}
      onChange={(e) => {
        let v = normalizeIntegerInput(e.target.value, max);
        // 輸入當下就把月、日固定在最大值（月 12、日依該月天數）
        if (key === 'M') v = clampMonth(v);
        if (key === 'D') v = clampDay(v, hasYear ? y : '', m);
        set(`${prefix}${key}`, v);
        // 改了年或月之後，已填的日超過新的天數時一併調整（例：3 月 31 日改成 2 月）
        if (hasDay && key !== 'D' && d) {
          const nextYear = hasYear ? (key === 'Y' ? v : y) : '';
          const fixed = clampDay(d, nextYear, key === 'M' ? v : m);
          if (fixed !== d) set(`${prefix}D`, fixed);
        }
        const deleting = (e.nativeEvent as InputEvent).inputType?.startsWith('delete');
        if (!deleting && next?.current && full?.(v)) next.current.focus();
      }}
      onBlur={(e) => {
        // 0 可暫留供輸入 01；離開欄位後月、日不能維持為 0。
        if (key !== 'Y' && e.currentTarget.value === '0') set(`${prefix}${key}`, '01');
      }}
    />
    </DatePart>
  );

  return (
    <div className="rocdate">
      {(hasYear || leadingLabel) && <span className="rocdate__unit">{leadingLabel}{hasYear ? '民國' : ''}</span>}
      {hasYear && part('Y', y, 3, `${label}（民國年）`, month, (v) => v.length >= 3 || (v.length === 2 && v[0] !== '1'))}
      {part('M', m, 2, `${label}（月）`, hasDay ? day : undefined, (v) => v.length >= 2 || (v.length === 1 && v > '1'))}
      {hasDay && part('D', d, 2, `${label}（日）`)}
    </div>
  );
}

/** 年資／期間：年 0–120、剩餘月 0–11，與日曆月份的 1–12 分開。 */
export function DurationInputs({ yearsName, monthsName, label }: { yearsName: string; monthsName: string; label: string }) {
  return <div className="rocdate">
    <DatePart unit="年" year><TextInput name={yearsName} digits maxLength={3} maxValue={120} ariaLabel={`${label}（年數）`} /></DatePart>
    <DatePart unit="月"><TextInput name={monthsName} digits maxLength={2} maxValue={11} ariaLabel={`${label}（月數）`} /></DatePart>
  </div>;
}

/** 只有民國年份的選填題，沿用相同的三位數欄寬。 */
export function RocYearInput({ name, label }: { name: string; label: string }) {
  return <div className="rocdate">
    <span className="rocdate__unit">民國</span>
    <DatePart unit="年" year><TextInput name={name} digits maxLength={3} ariaLabel={label} /></DatePart>
  </div>;
}

/** 「今天」按鈕：帶入台灣時間的今天 */
export function TodayButton({ prefix }: { prefix: string }) {
  const { set, readOnly } = useFormContext();
  if (readOnly) return null;
  return (
    <button
      type="button"
      className="btn btn--soft btn--mini"
      onClick={() => {
        const t = todayRoc();
        set(`${prefix}Y`, t.y);
        set(`${prefix}M`, t.m);
        set(`${prefix}D`, t.d);
      }}
    >
      今天
    </button>
  );
}

/** 單選題；codes 時在選項前顯示代碼（院所區） */
export function Choices({
  name,
  options,
  className,
  codes,
}: {
  name: string;
  options: readonly Option[];
  className?: string;
  codes?: boolean;
}) {
  const { set, readOnly } = useFormContext();
  const value = useText(name);
  // 離開的頁面會隱藏保留在同一份文件；群組名稱若相同，瀏覽器會讓兩頁的單選鈕互相取消選取
  const group = `${name}-${useId()}`;
  return (
    <div className={`choices${className ? ` ${className}` : ''}`}>
      {options.map(([v, label]) => (
        <label className="choice" key={v}>
          <input
            type="radio"
            name={group}
            value={v}
            checked={value === v}
            disabled={readOnly}
            onChange={() => set(name, v)}
          />
          <span>
            {codes ? (
              <span className="choice__text">
                <span className="choice__code">{codeOf(v)}</span>
                {label}
              </span>
            ) : (
              label
            )}
          </span>
        </label>
      ))}
    </div>
  );
}

/**
 * 複選題；欄位定義的互斥選項（例：「以上均無」）勾選時會清掉其他選項，反之亦然。
 * 欄位定義有最多可選幾項時，選滿後其餘選項停用；codes 時在選項前顯示代碼（院所區）。
 */
export function Checks({
  name,
  options,
  className = 'choices',
  ariaLabel,
  codes,
}: {
  name: string;
  options: readonly Option[];
  className?: string;
  ariaLabel?: string;
  codes?: boolean;
}) {
  const { def, values, set, readOnly } = useFormContext();
  const current = Array.isArray(values[name]) ? (values[name] as string[]) : [];
  const spec = def.fields[name];
  const exclusive = spec?.exclusive ?? [];
  const full = spec?.maxPick != null && current.length >= spec.maxPick;
  const check = (v: string) =>
    exclusive.includes(v) ? [v] : [...current.filter((item) => !exclusive.includes(item)), v];
  return (
    <div className={className} role="group" aria-label={ariaLabel}>
      {options.map(([v, label]) => (
        <label className="choice" key={v}>
          <input
            type="checkbox"
            name={name}
            value={v}
            checked={current.includes(v)}
            disabled={readOnly || (full && !current.includes(v))}
            onChange={(e) => set(name, e.target.checked ? check(v) : current.filter((item) => item !== v))}
          />
          <span>
            {codes ? (
              <span className="choice__text">
                <span className="choice__code">{codeOf(v)}</span>
                {label}
              </span>
            ) : (
              label
            )}
          </span>
        </label>
      ))}
    </div>
  );
}

/** 多行文字（例：臨床所見、其他建議） */
export function TextArea({
  name,
  id,
  maxLength,
  rows = 3,
  placeholder,
  ariaLabel,
}: {
  name: string;
  id?: string;
  maxLength: number;
  rows?: number;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const { set, readOnly } = useFormContext();
  const value = useText(name);
  return (
    <textarea
      className="input"
      id={id}
      name={name}
      value={value}
      rows={rows}
      maxLength={maxLength}
      placeholder={placeholder}
      aria-label={ariaLabel}
      disabled={readOnly}
      onChange={(e) => set(name, e.target.value)}
      onBlur={(e) => {
        const v = e.target.value.trim();
        if (v !== value) set(name, v);
      }}
    />
  );
}

/** 單一勾選（勾選時值為 '1'） */
export function Flag({ name, children }: { name: string; children: ReactNode }) {
  const { set, readOnly } = useFormContext();
  const checked = useText(name) === '1';
  return (
    <label className="check">
      <input
        type="checkbox"
        name={name}
        value="1"
        checked={checked}
        disabled={readOnly}
        onChange={(e) => set(name, e.target.checked ? '1' : '')}
      />
      <span>{children}</span>
    </label>
  );
}

function CountyTown({
  countyKey,
  townKey,
  countyCaption = '縣市',
  townCaption = '鄉鎮市區',
}: {
  countyKey: string;
  townKey: string;
  countyCaption?: string;
  townCaption?: string;
}) {
  const { set, readOnly } = useFormContext();
  const county = useText(countyKey);
  const town = useText(townKey);
  const towns = TW_DISTRICTS[county] ?? [];
  return (
    <>
      <label className="addr__item">
        <span className="addr__cap">{countyCaption}</span>
        <select
          className="input"
          name={countyKey}
          value={county}
          disabled={readOnly}
          autoComplete="off"
          onChange={(e) => {
            set(countyKey, e.target.value);
            set(townKey, '');
          }}
        >
          <option value="">請選擇</option>
          {TW_COUNTIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
      <label className="addr__item">
        <span className="addr__cap">{townCaption}</span>
        <select
          className="input"
          name={townKey}
          value={towns.includes(town) ? town : ''}
          disabled={readOnly || towns.length === 0}
          onChange={(e) => set(townKey, e.target.value)}
        >
          <option value="">{towns.length ? '請選擇' : '請先選縣市'}</option>
          {towns.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

/** 只需縣市（例：成人預防保健的戶籍地） */
export function CountySelect({ name, id }: { name: string; id?: string }) {
  const { set, readOnly } = useFormContext();
  const county = useText(name);
  return (
    <select
      className="input"
      id={id}
      name={name}
      value={county}
      disabled={readOnly}
      autoComplete="off"
      onChange={(e) => set(name, e.target.value)}
    >
      <option value="">請選擇</option>
      {TW_COUNTIES.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  );
}

/** 只需縣市與鄉鎮市區（例：戶籍地址） */
export function RegionInputs({ countyKey, townKey }: { countyKey: string; townKey: string }) {
  return (
    <div className="addr">
      <CountyTown countyKey={countyKey} townKey={townKey} />
    </div>
  );
}

/** 現住址：縣市、鄉鎮市區、村里、鄰、路街、段、巷、弄、號、樓、之（幾樓之幾） */
export function AddressInputs({ prefix }: { prefix: string }) {
  const affix = (key: string, unit: string, max: number, cls: string, aria: string, numeric = true) => (
    <label className={`addr__item ${cls}`}>
      <span className="affix">
        <TextInput
          name={`${prefix}${key}`}
          maxLength={max}
          stripSuffix={unit}
          inputMode={numeric ? 'numeric' : undefined}
          ariaLabel={aria}
        />
        <span className="affix__text">{unit}</span>
      </span>
    </label>
  );
  return (
    <div className="addr">
      <CountyTown countyKey={`${prefix}County`} townKey={`${prefix}Town`} />
      <label className="addr__item addr__item--village">
        <span className="addr__cap">
          村／里 <span className="opt">選填</span>
        </span>
        <TextInput name={`${prefix}Village`} maxLength={12} placeholder="例：光明里" />
      </label>
      {affix('Lin', '鄰', 4, 'addr__item--lin', '鄰（選填）')}
      <label className="addr__item addr__item--road">
        <span className="addr__cap">路／街</span>
        <TextInput name={`${prefix}Road`} maxLength={16} placeholder="例：中山路" />
      </label>
      {affix('Sec', '段', 4, 'addr__item--sm', '段（選填）')}
      {affix('Lane', '巷', 6, 'addr__item--sm', '巷（選填）')}
      {affix('Alley', '弄', 6, 'addr__item--sm', '弄（選填）')}
      {affix('No', '號', 10, 'addr__item--md', '號', false)}
      {affix('Floor', '樓', 8, 'addr__item--md', '樓（選填）', false)}
      <label className="addr__item addr__item--md">
        <span className="affix">
          <span className="affix__text">之</span>
          <TextInput name={`${prefix}FloorSub`} maxLength={4} inputMode="numeric" ariaLabel="樓之幾（選填）" />
        </span>
      </label>
    </div>
  );
}
