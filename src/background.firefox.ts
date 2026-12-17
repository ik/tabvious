declare const browser: { sidebarAction: { open(): Promise<void> } };

chrome.action.onClicked.addListener(() => {
  // Firefox only opens the sidebar synchronously inside the toolbar gesture that grants activeTab.
  void browser.sidebarAction.open().catch(console.error);
  void chrome.runtime.sendMessage({ type: 'activation' }).catch(() => {});
});
