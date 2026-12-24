<template>
  <!-- A page keeps drafts, results and open dialogs for one user, agent or
       provider. The key gives the next one a page of its own. -->
  <RouterView v-slot="{ Component, route }">
    <component :is="Component" :key="String(route.params.id ?? '')" />
  </RouterView>
</template>
