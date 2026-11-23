<script setup lang="ts">
// shadcn-vue CLI로 다시 설치하면 애니메이션 커스터마이즈가 덮어써진다
import type { CheckboxRootEmits, CheckboxRootProps } from "reka-ui";
import type { HTMLAttributes } from "vue";
import { reactiveOmit } from "@vueuse/core";
import { CheckboxIndicator, CheckboxRoot, useForwardPropsEmits } from "reka-ui";
import { Check, Minus } from "lucide-vue-next";
import { cn } from "@/lib/utils";

const props = defineProps<
  CheckboxRootProps & { class?: HTMLAttributes["class"] }
>();

const emits = defineEmits<CheckboxRootEmits>();

const delegatedProps = reactiveOmit(props, "class");

const forwarded = useForwardPropsEmits(delegatedProps, emits);
</script>

<template>
  <CheckboxRoot
    v-slot="{ state }"
    data-slot="checkbox"
    v-bind="forwarded"
    :class="
      cn(
        'peer border-input dark:bg-input/30 flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border shadow-xs outline-none',
        'transition-all duration-200 ease-out',
        'enabled:hover:border-primary/60 data-[state=unchecked]:enabled:hover:bg-primary/5 data-[state=unchecked]:enabled:hover:scale-110 enabled:active:scale-90',
        'data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground dark:data-[state=checked]:bg-primary data-[state=checked]:border-primary data-[state=checked]:shadow-sm data-[state=checked]:shadow-primary/30',
        'data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground dark:data-[state=indeterminate]:bg-primary data-[state=indeterminate]:border-primary',
        'data-[state=checked]:animate-in data-[state=checked]:zoom-in-90 data-[state=checked]:duration-200',
        'motion-reduce:transition-none motion-reduce:animate-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100',
        'focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50',
        props.class,
      )
    "
  >
    <CheckboxIndicator
      data-slot="checkbox-indicator"
      class="flex items-center justify-center text-current"
    >
      <Minus
        v-if="state === 'indeterminate'"
        class="animate-minus-draw size-3.5 stroke-[3.5]"
      />
      <Check v-else class="animate-check-draw size-3.5 stroke-[3.5]" />
    </CheckboxIndicator>
  </CheckboxRoot>
</template>
