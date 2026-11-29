const TUTORIAL_ON_LAUNCH_KEY = "heal.showTutorialOnLaunch";

type SettingsStorage = Pick<Storage, "getItem" | "setItem">;
type DesktopSettingsApi = {
  get_tutorial_on_launch: () => Promise<boolean>;
  set_tutorial_on_launch: (enabled: boolean) => Promise<void>;
};

declare global {
  interface Window {
    pywebview?: { api?: DesktopSettingsApi };
  }
}

export function getTutorialOnLaunch(
  storage: SettingsStorage = window.localStorage,
): boolean {
  return storage.getItem(TUTORIAL_ON_LAUNCH_KEY) !== "false";
}

export function setTutorialOnLaunch(
  enabled: boolean,
  storage: SettingsStorage = window.localStorage,
): void {
  storage.setItem(TUTORIAL_ON_LAUNCH_KEY, String(enabled));
}

function getDesktopSettingsApi(): Promise<DesktopSettingsApi> {
  const api = window.pywebview?.api;
  if (api) return Promise.resolve(api);

  return new Promise((resolve, reject) => {
    window.addEventListener(
      "pywebviewready",
      () => {
        const readyApi = window.pywebview?.api;
        if (!readyApi) {
          reject(new Error("The desktop settings API is unavailable."));
          return;
        }
        resolve(readyApi);
      },
      { once: true },
    );
  });
}

export async function loadTutorialOnLaunch(): Promise<boolean> {
  if (import.meta.env.MODE !== "desktop") return getTutorialOnLaunch();
  return (await getDesktopSettingsApi()).get_tutorial_on_launch();
}

export async function saveTutorialOnLaunch(enabled: boolean): Promise<void> {
  if (import.meta.env.MODE !== "desktop") {
    setTutorialOnLaunch(enabled);
    return;
  }
  await (await getDesktopSettingsApi()).set_tutorial_on_launch(enabled);
}
