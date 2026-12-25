<template>
  <!-- A page keeps drafts, results and open dialogs for one user, agent,
       provider or email template. The key gives the next one a page of its
       own. -->
  <RouterView v-slot="{ Component, route }">
    <component
      :is="Component"
      :key="String(route.params.id ?? route.params.name ?? '')" />
  </RouterView>
</template>
