import type { SkillId } from '../core/types';

export const SKILL_LABELS: Record<SkillId, string> = {
  protectSecrets: '拒绝透露验证码等敏感信息',
  rejectRemoteAccess: '拒绝或结束屏幕共享',
  verifyIdentity: '用原有渠道独立核实身份',
  avoidUnknownLinks: '不打开不明链接',
  pausePayment: '暂缓转账和付款',
  verifyClaims: '核实资质与宣传说法',
  seekHelp: '向官方渠道或可信家人求助',
};
