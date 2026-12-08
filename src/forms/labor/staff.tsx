'use client';

import { ChartNoField } from '@/components/forms/sections';

/** 勞工健檢院所確認：核對問卷，並可填選填的病歷號（印在檢查紀錄頁右上角） */
export function LaborStaff() {
  return (
    <>
      <p className="notice">本表由受檢者填寫，請核對上方問卷後按「確認送出」。如需修正答案，請由受檢者在原裝置退回修改並重新送出。</p>
      <ChartNoField name="labor.chartNo" hint="填寫後會印在健康檢查紀錄右上角。" />
    </>
  );
}
