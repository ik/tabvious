chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(console.error);

chrome.action.onClicked.addListener(tab => {
  if (!tab.id) return;
  // Open synchronously inside the toolbar gesture that grants activeTab.
  void chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.error);
  void chrome.runtime.sendMessage({ type: 'activation' }).catch(() => {});
});
