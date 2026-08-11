/** 今天的日期字符串 YYYY-MM-DD */
export const todayStr = () => new Date().toISOString().slice(0, 10);

/** 今天的日期字符串 YYYY/MM/DD */
export const todaySlash = (): string => {
  const d = new Date();
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
};

/** 日期加 N 天 */
export const addDays = (d: string, n: number): string => {
  const dt = new Date(d);
  dt.setDate(dt.getDate() + n);
  return dt.toISOString().slice(0, 10);
};
