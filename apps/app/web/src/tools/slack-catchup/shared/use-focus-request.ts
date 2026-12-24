import { useEffect, useState, type RefObject } from "react";

/** Xin focus một phần tử sau lần vẽ kế tiếp (phần tử có thể chưa vẽ hoặc chưa đổi thuộc tính lúc xử lý sự kiện). */
export function useFocusRequest(): (ref: RefObject<HTMLElement>) => void {
  const [request, setRequest] = useState<{ readonly ref: RefObject<HTMLElement> } | null>(null);
  useEffect(() => request?.ref.current?.focus(), [request]);
  return (ref) => setRequest({ ref });
}
