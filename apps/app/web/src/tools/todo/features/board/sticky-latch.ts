/** Luật chốt của thẻ sticky con (158): đã giữ lúc sticky đã đóng thì còn phải chờ con trỏ (focus) rời thẻ. Thuần. */
export const latchOf = (latched: boolean, closed: boolean, holds: boolean): boolean => closed && (holds || latched);

export const releases = (latched: boolean, holds: boolean, focusInside: boolean): boolean => latched && !holds && !focusInside;
