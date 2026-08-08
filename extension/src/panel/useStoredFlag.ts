import { useCallback, useEffect, useState } from 'react';

/** 界面偏好存 chrome.storage，重开面板或换页面都还在 */
export function useStoredFlag(key: string, initial: boolean) {
  const [value, setValue] = useState(initial);

  useEffect(() => {
    let alive = true;
    chrome.storage.local
      .get(key)
      .then((data) => {
        if (alive && typeof data[key] === 'boolean') setValue(data[key]);
      })
      // 扩展重载后残留的孤儿内容脚本会让 storage 调用 reject，保持默认值即可
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);

  const update = useCallback(
    (next: boolean) => {
      setValue(next);
      chrome.storage.local.set({ [key]: next }).catch(() => {});
    },
    [key]
  );

  return [value, update] as const;
}
