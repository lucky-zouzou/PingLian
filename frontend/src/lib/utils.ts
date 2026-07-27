/** 今天的日期字符串 YYYY-MM-DD */
export const todayStr = () => new Date().toISOString().slice(0, 10);

/** 日期加 N 天 */
export const addDays = (d: string, n: number): string => {
  const dt = new Date(d);
  dt.setDate(dt.getDate() + n);
  return dt.toISOString().slice(0, 10);
};
