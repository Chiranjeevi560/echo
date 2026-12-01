const el = (id: string) => document.getElementById(id) as HTMLInputElement;
void chrome.storage.local.get({ token: '', on: false }).then((s) => { el('token').value = String(s.token); el('on').checked = Boolean(s.on); });
el('save').addEventListener('click', () => {
  void chrome.storage.local.set({ token: el('token').value.trim(), on: el('on').checked }).then(() => { document.getElementById('msg')!.textContent = 'Saved'; });
});
