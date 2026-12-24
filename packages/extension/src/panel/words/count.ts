/** Numbers with their noun, in English. */

export const count = (amount: number, one: string, many = `${one}s`) =>
  `${amount} ${amount === 1 ? one : many}`;
export const drafts = (amount: number) => count(amount, "draft");
