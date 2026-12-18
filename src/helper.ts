export interface QiankunProps {
  container?: HTMLElement;
  [x: string]: any;
};

export type QiankunLifeCycle = {
  bootstrap: () => void | Promise<void>;
  mount: (props: QiankunProps) => void | Promise<void>;
  unmount: (props: QiankunProps) => void | Promise<void>;
  update: (props: QiankunProps) => void | Promise<void>;
};

export interface QiankunWindow {
  // eslint-disable-next-line @typescript-eslint/naming-convention
  __POWERED_BY_QIANKUN__?: boolean;
  [x: string]: any
}

export type QiankunHookRecord = {
  proxy: QiankunWindow | null;
  poweredByQiankun: boolean;
};

declare global {
  interface Window {
    __QIANKUN_PLUGIN_HOOKS__?: Record<string, QiankunHookRecord>;
  }
}

// 兼容旧版用法：模块求值时尽快读到 window.proxy。
// 注意：new Promise 实现中 ESM 模块异步求值时 window.proxy 可能已被其它微应用覆盖，
// 多微应用并发挂载场景请使用 getQiankunWindow(qiankunName) 或传入 qiankunName。
export const qiankunWindow: QiankunWindow = typeof window !== 'undefined' ? (window.proxy || window) : {}

// 从真实 window 上按应用名读取入口脚本同步捕获的 proxy，避免依赖全局单槽位 window.proxy
export const getQiankunWindow = (qiankunName?: string): QiankunWindow => {
  if (typeof window === 'undefined') {
    return {}
  }
  if (qiankunName) {
    const hook = window.__QIANKUN_PLUGIN_HOOKS__ && window.__QIANKUN_PLUGIN_HOOKS__[qiankunName]
    if (hook && hook.proxy) {
      return hook.proxy
    }
  }
  return qiankunWindow
}

export const renderWithQiankun = (qiankunLifeCycle: QiankunLifeCycle, qiankunName?: string) => {
  // 传了 qiankunName 时按应用名读取各自捕获的 proxy；未传则回退旧行为
  const targetWindow = qiankunName ? getQiankunWindow(qiankunName) : qiankunWindow
  // 函数只有一次执行机会，需要把生命周期赋值给全局
  if (targetWindow?.__POWERED_BY_QIANKUN__) {
    if (!window.moudleQiankunAppLifeCycles) {
      window.moudleQiankunAppLifeCycles = {}
    }
    const appName = qiankunName || targetWindow.qiankunName
    if (appName) {
      window.moudleQiankunAppLifeCycles[appName] = qiankunLifeCycle
    } else {
      console.error('[vite-plugin-qiankun-strong] failed to resolve qiankun app name while registering lifecycle; pass qiankunName explicitly')
    }
  }
}

export const isPoweredByQiankun = (qiankunName?: string): boolean => {
  const targetWindow = qiankunName ? getQiankunWindow(qiankunName) : qiankunWindow
  return !!(targetWindow && targetWindow.__POWERED_BY_QIANKUN__)
}

export default renderWithQiankun
