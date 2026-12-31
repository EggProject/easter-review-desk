import type { PreferenceStorage } from "@easter-review-desk/extension-sign-in/address-storage"
import type { ExtensionSettings } from "@easter-review-desk/extension-sign-in/settings"

export function observeLocalStorage(area: ExtensionSettings["storageArea"], listener: Parameters<PreferenceStorage["observe"]>[0]) {
  function receive(changes: Record<string, chrome.storage.StorageChange>, changedArea: string) {
    if (changedArea === area) listener(changes)
  }
  chrome.storage.onChanged.addListener(receive)
  return () => { chrome.storage.onChanged.removeListener(receive) }
}

export function preferenceStorage(area: ExtensionSettings["storageArea"]): PreferenceStorage {
  const storage = chrome.storage[area]
  return {
    get: key => storage.get(key),
    set: items => storage.set(items),
    remove: key => storage.remove(key),
    observe: listener => observeLocalStorage(area, listener),
  }
}

export const openOptions = () => chrome.runtime.openOptionsPage()
