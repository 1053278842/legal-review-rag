import { createRouter, createWebHashHistory } from 'vue-router'
import AppShell from '../layouts/AppShell.vue'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      component: AppShell,
      redirect: '/review',
      children: [
        {
          path: 'review',
          name: 'review',
          component: () => import('../views/ReviewWorkspace.vue'),
          meta: { title: '智能审查', reviewLayout: true },
        },
        {
          path: 'laws',
          name: 'laws',
          component: () => import('../views/LawsView.vue'),
          meta: { title: '法律法规条文库' },
        },
        {
          path: 'opinions',
          name: 'opinions',
          component: () => import('../views/OpinionsView.vue'),
          meta: { title: '专家意见库' },
        },
        {
          path: 'templates',
          name: 'templates',
          component: () => import('../views/TemplatesView.vue'),
          meta: { title: '文书模板库' },
        },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/review' },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

router.afterEach((to) => {
  document.title = `${to.meta.title ?? '中银法审'} · 中银法审`
})

export default router
