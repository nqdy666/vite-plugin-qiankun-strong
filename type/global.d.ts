declare interface Window {
  proxy: Window;
  moudleQiankunAppLifeCycles: any
}

declare module 'virtual:vite-plugin-qiankun-strong' {
  export const qiankunName: string
  export const qiankunWindow: Record<string, any>
  export const getQiankunWindow: () => Record<string, any>
  export const isQiankun: () => boolean
  export const renderWithQiankun: (qiankunLifeCycle: any) => void
  export default renderWithQiankun
}
