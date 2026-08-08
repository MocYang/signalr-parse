// service worker 只做一件事：把图标点击变成「当前这个标签页」的面板开关。
//
// 面板 bundle 含 React 与 msgpack，不能常驻注入每个页面，
// 所以第一次点击才注入；之后由常驻的内容脚本就地切换显隐。
// 这样面板天然只属于点开它的那个标签页，切页不会跟过去。

chrome.action.onClicked.addListener(async (tab) => {
  if (tab.id === undefined) return;

  try {
    const res = await chrome.tabs.sendMessage(tab.id, { kind: 'toggle-panel' });
    if ((res as { handled?: boolean } | undefined)?.handled) return;
  } catch {
    // 内容脚本不在（chrome:// 等受限页面），下面的注入同样会失败，交给 catch
  }

  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['panel.js'] });
  } catch {
    /* 受限页面无法注入，静默即可 */
  }
});
