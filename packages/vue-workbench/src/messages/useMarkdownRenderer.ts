import { computed, onMounted, ref, shallowRef, watch } from "vue";

type Renderer = typeof import("./markdownRenderer");
const renderer = shallowRef<Renderer>();
let pending: Promise<void> | undefined;

function load() {
  pending ??= import("./markdownRenderer")
    .then((module) => {
      renderer.value = module;
    })
    .catch(() => {
      // 分块暂时不可用时保留原文；下次需要富文本时允许重试。
      pending = undefined;
    });
}

export function useMarkdownRenderer(needed: () => boolean) {
  // 服务端首屏与客户端水合都先输出原文，即使另一个应用已加载本模块。
  const mounted = ref(false);
  onMounted(() => {
    mounted.value = true;
  });
  watch(
    () => mounted.value && needed(),
    (value) => {
      if (value && !renderer.value) load();
    },
    { immediate: true },
  );
  return computed(() => (mounted.value ? renderer.value : undefined));
}
