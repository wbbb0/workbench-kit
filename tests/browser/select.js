import { createApp, h, ref } from "vue";
import WorkbenchSelect from "../../packages/vue-workbench/src/primitives/WorkbenchSelect.vue";
import "../../packages/vue-workbench/src/style.css";

createApp({
  setup() {
    const modelValue = ref("");
    const action = ref("");
    const options = [
      { value: "first", label: "第一个", group: "前一组" },
      { value: "disabled", label: "已禁用", group: "前一组", disabled: true },
      { value: "last", label: "最后一个", group: "后一组" },
    ];
    return () => h("form", { id: "form" }, [
      h("label", { for: "select" }, "选项"),
      h(WorkbenchSelect, {
        id: "select",
        class: "w-auto",
        name: "selected",
        placeholder: "请选择",
        required: true,
        searchable: true,
        modelValue: modelValue.value,
        options,
        actions: [{ id: "create", label: "创建" }],
        "onUpdate:modelValue": value => { modelValue.value = value; },
        onAction: id => { action.value = id; },
      }),
      h("button", { type: "button", id: "after" }, "后续操作"),
      h("output", { id: "action" }, action.value),
    ]);
  },
}).mount("#app");
