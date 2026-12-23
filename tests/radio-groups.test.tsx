import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { FormContext } from '@/components/forms/context';
import { useFormState } from '@/components/forms/use-form-state';
import { HpPublic } from '@/forms/hp/public';
import { hpDef } from '@/lib/forms/defs/hp';
import { hpPublicSample } from './fixtures';

function Case() {
  const form = useFormState(hpDef, hpPublicSample(), { rules: hpDef.publicRules });
  return <FormContext.Provider value={form.ctx}><HpPublic prefilled={false} /></FormContext.Provider>;
}

/** 依畫面順序列出每題（role="radiogroup"）單選鈕的群組名稱 */
const groups = (html: string) =>
  html.split('role="radiogroup"').slice(1)
    .map((part) => (part.match(/<input type="radio"[^>]*>/g) ?? []).map((tag) => /name="([^"]+)"/.exec(tag)![1]));

// 離開的案件頁會由 Next 隱藏保留在同一份文件；同名的單選鈕會被瀏覽器當成同一組，互相取消選取
it('同一頁有兩份案件時，單選鈕的群組各自獨立', () => {
  const all = groups(renderToStaticMarkup(<><Case /><Case /></>));
  const first = all.slice(0, all.length / 2);
  const second = all.slice(all.length / 2);
  expect(first.length).toBeGreaterThan(3);
  const names = new Set(first.flat());
  expect(second.flat().filter((name) => names.has(name))).toEqual([]);
});

it('同一題的選項仍屬同一組，不同題不共用', () => {
  const all = groups(renderToStaticMarkup(<Case />)).filter((names) => names.length > 0);
  for (const names of all) expect(new Set(names).size).toBe(1);
  expect(new Set(all.map(([name]) => name)).size).toBe(all.length);
});
