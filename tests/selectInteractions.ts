import { afterEach } from "vitest";
import { nextTick } from "vue";

const attached = new Set<Element>();

afterEach(() => {
  for (const element of attached) element.remove();
  attached.clear();
});

export async function openSelect(trigger: { element: Element; trigger: (event: string) => Promise<void> }) {
  if (!trigger.element.isConnected) {
    let container = trigger.element;
    while (container.parentElement) container = container.parentElement;
    document.body.append(container);
    attached.add(container);
  }
  if (trigger.element.getAttribute("aria-expanded") !== "true") await trigger.trigger("click");
  const id = trigger.element.getAttribute("aria-controls");
  const popup = id && document.getElementById(id);
  if (!popup) throw new Error("选择器未打开");
  return popup;
}

export async function chooseSelect(trigger: Parameters<typeof openSelect>[0], value: string) {
  const popup = await openSelect(trigger);
  const option = [...popup.querySelectorAll<HTMLButtonElement>("[role='option']")]
    .find(option => option.dataset.optionValue === value);
  if (!option || option.disabled) throw new Error(`选项不可用：${value}`);
  option.click();
  await nextTick();
}
