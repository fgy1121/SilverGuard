import type { Choice, FeedbackNode, SafeActionNode, Scenario, SkillId, TrainingNode } from '../core/types';

const choice = (id: string, label: string, safety: Choice['safety'], skills: SkillId[], feedback: string): Choice => ({
  id, label, safety, skills, feedback, nextId: `${id}-feedback`,
});
const feedback = (nodeId: string, choiceId: string, skills: SkillId[], safeActionId: string, retry: boolean): FeedbackNode => ({
  id: nodeId, kind: 'feedback', choiceId, skills, safeActionId, retry, text: '',
});
const action = (
  id: string,
  text: string,
  actionLabel: string,
  skills: SkillId[],
  nextId: string,
  steps: string[],
  simulation: SafeActionNode['simulation'] = 'checklist',
  ordered = false,
): SafeActionNode => ({
  id, kind: 'safeAction', text, actionLabel, skills, nextId, steps, simulation, ordered,
});
const prompt = (id: string, text: string, skills: SkillId[], choices: Choice[]): TrainingNode => ({
  id, kind: 'choice', text, skills, choices,
});

export const SCENARIOS: Scenario[] = [
  {
    id: 'S01', version: 2, theme: '陌生客服', title: '验证码不能给陌生人',
    description: '练习拒绝敏感信息要求，并结束联系、独立核实。', skills: ['protectSecrets', 'verifyIdentity', 'seekHelp'], sourceIds: ['R1', 'R3', 'R6'], startId: 's01-c1',
    nodes: [
      prompt('s01-c1', '一位自称客服的陌生人说，需要短信验证码才能“保护账户”。你会怎么做？', ['protectSecrets'], [
        choice('s01-a', '拒绝提供验证码', 'protective', ['protectSecrets', 'seekHelp'], '验证码与账户安全有关，不能交给陌生人。你选择了保护信息，并准备向官方渠道求助。'),
        choice('s01-b', '把验证码告诉对方', 'needs_review', ['protectSecrets'], '这个请求涉及敏感信息。先停止提供信息，再通过自己查找的官方渠道核实。'),
        choice('s01-c', '先停下来，不提供', 'uncertain', ['protectSecrets'], '暂停并拒绝提供是合理的安全行为。不确定时，可以先停止操作。'),
      ]),
      feedback('s01-a-feedback', 's01-a', ['protectSecrets', 'seekHelp'], 's01-safe1', false),
      feedback('s01-b-feedback', 's01-b', ['protectSecrets'], 's01-safe1', true),
      feedback('s01-c-feedback', 's01-c', ['protectSecrets'], 's01-safe1', false),
      action('s01-safe1', '现在，亲自完成模拟安全动作。不会发送短信，也不会联系任何人。', '拒绝提供，结束联系并向官方渠道求助（模拟）', ['protectSecrets', 'seekHelp'], 's01-c2', ['结束模拟联系'], 'contact'),
      prompt('s01-c2', '对方催促你一直保持通话，还说“不要自己找官方号码”。下一步怎么处理？', ['verifyIdentity'], [
        choice('s01-d', '结束联系，自己查找官方渠道', 'protective', ['verifyIdentity', 'seekHelp'], '结束可疑联系，使用自己找到的官方渠道，能减少被对方引导的风险。'),
        choice('s01-e', '继续听对方安排', 'needs_review', ['verifyIdentity'], '不要由可疑联系人控制核实方式。先暂停，再独立查找可信渠道。'),
        choice('s01-f', '请可信家人一起核实', 'uncertain', ['verifyIdentity', 'seekHelp'], '寻求可信家人帮助是合理选择，核实仍应通过独立找到的官方渠道。'),
      ]),
      feedback('s01-d-feedback', 's01-d', ['verifyIdentity', 'seekHelp'], 's01-safe2', false),
      feedback('s01-e-feedback', 's01-e', ['verifyIdentity'], 's01-safe2', true),
      feedback('s01-f-feedback', 's01-f', ['verifyIdentity', 'seekHelp'], 's01-safe2', false),
      action('s01-safe2', '这是模拟卡片，不会打开网页或拨打电话。', '通过自己查找的官方渠道核实（模拟）', ['verifyIdentity', 'seekHelp'], 's01-summary', ['自己查找官方入口', '不采用对方提供的渠道']),
      { id: 's01-summary', kind: 'summary', text: '你完成了“拒绝敏感信息＋独立核实”的练习。', skills: ['protectSecrets', 'verifyIdentity'] },
    ],
  },
  {
    id: 'S02', version: 2, theme: '屏幕共享', title: '屏幕共享要拒绝',
    description: '练习在远程指导下保护屏幕和账户信息。', skills: ['rejectRemoteAccess', 'seekHelp'], sourceIds: ['R1', 'R7'], startId: 's02-c1',
    nodes: [
      prompt('s02-c1', '一位陌生人要求你开启屏幕共享，说是为了“远程处理问题”。你会怎么做？', ['rejectRemoteAccess'], [
        choice('s02-c', '先暂停，不共享', 'uncertain', ['rejectRemoteAccess'], '暂停并拒绝共享是合理的安全行为，不需要冒险试一试。'),
        choice('s02-a', '拒绝共享屏幕', 'protective', ['rejectRemoteAccess'], '屏幕共享可能暴露账户和验证信息。拒绝共享是保护行为。'),
        choice('s02-b', '按对方要求开启共享', 'needs_review', ['rejectRemoteAccess'], '不要向陌生人开放屏幕。立即停止共享，并通过官方渠道求助。'),
      ]),
      feedback('s02-a-feedback', 's02-a', ['rejectRemoteAccess'], 's02-safe1', false),
      feedback('s02-b-feedback', 's02-b', ['rejectRemoteAccess'], 's02-safe1', true),
      feedback('s02-c-feedback', 's02-c', ['rejectRemoteAccess'], 's02-safe1', false),
      action('s02-safe1', '这里只模拟“结束共享”的动作，不会请求任何设备权限。', '结束模拟共享（模拟）', ['rejectRemoteAccess'], 's02-c2', ['结束模拟屏幕共享'], 'screenShare'),
      prompt('s02-c2', '如果此前已经共享过屏幕，你应该怎么做？', ['seekHelp'], [
        choice('s02-d', '立即停止，并联系官方渠道求助', 'protective', ['rejectRemoteAccess', 'seekHelp'], '先切断共享，再通过银行或服务方的官方渠道评估账户安全。'),
        choice('s02-e', '继续共享，看看对方做什么', 'needs_review', ['seekHelp'], '不要继续暴露屏幕。先停止共享，保留必要记录并向官方渠道求助。'),
        choice('s02-f', '请家人陪同，联系官方渠道', 'uncertain', ['seekHelp'], '让可信家人陪同是合理选择；账户问题仍应联系正规官方渠道。'),
      ]),
      feedback('s02-d-feedback', 's02-d', ['rejectRemoteAccess', 'seekHelp'], 's02-safe2', false),
      feedback('s02-e-feedback', 's02-e', ['seekHelp'], 's02-safe2', true),
      feedback('s02-f-feedback', 's02-f', ['seekHelp'], 's02-safe2', false),
      action('s02-safe2', '这是模拟求助动作，不会拨打真实电话。', '停止共享并寻求官方帮助（模拟）', ['rejectRemoteAccess', 'seekHelp'], 's02-summary', ['确认共享已结束', '记录官方求助渠道']),
      { id: 's02-summary', kind: 'summary', text: '你完成了“拒绝屏幕共享＋官方求助”的练习。', skills: ['rejectRemoteAccess', 'seekHelp'] },
    ],
  },
  {
    id: 'S03', version: 2, theme: '亲友求助', title: '紧急转账先核实',
    description: '练习用原有联系方式确认亲友身份，不仓促转账。', skills: ['pausePayment', 'verifyIdentity', 'seekHelp'], sourceIds: ['R3', 'R6', 'R7'], startId: 's03-c1',
    nodes: [
      prompt('s03-c1', '一条陌生号码发来的消息自称亲友，说情况紧急，要求马上转钱。你会怎么做？', ['pausePayment', 'verifyIdentity'], [
        choice('s03-a', '先不转钱，用原有号码核实并求助', 'protective', ['pausePayment', 'verifyIdentity', 'seekHelp'], '先暂停资金操作，再用你原来保存的联系方式确认，并请可信家人或官方渠道帮助，是正确的核实方式。'),
        choice('s03-b', '马上按消息转账', 'needs_review', ['pausePayment'], '紧急口吻不能代替身份核实。先暂停转账，通过原有联系方式确认。'),
        choice('s03-c', '请可信家人一起核实', 'uncertain', ['verifyIdentity', 'seekHelp'], '寻求可信家人帮助是合理选择，先不要转账。'),
      ]),
      feedback('s03-a-feedback', 's03-a', ['pausePayment', 'verifyIdentity', 'seekHelp'], 's03-safe1', false),
      feedback('s03-b-feedback', 's03-b', ['pausePayment'], 's03-safe1', true),
      feedback('s03-c-feedback', 's03-c', ['verifyIdentity', 'seekHelp'], 's03-safe1', false),
      action('s03-safe1', '这是模拟动作，不会选择联系人或发起转账。', '暂缓转账并找可信家人核实（模拟）', ['pausePayment', 'seekHelp'], 's03-c2', ['暂停模拟转账', '选择可信家人协助核实']),
      prompt('s03-c2', '对方提供了一个“新号码”，要求只打这个号码核实。你应该怎么做？', ['verifyIdentity'], [
        choice('s03-d', '使用通讯录里原有的联系方式', 'protective', ['verifyIdentity'], '使用原有联系方式独立核实，不采用可疑消息提供的新号码。'),
        choice('s03-e', '只打对方提供的新号码', 'needs_review', ['verifyIdentity'], '对方提供的新号码不能独立证明身份。改用你原来保存的渠道。'),
        choice('s03-f', '找其他可信亲友确认', 'uncertain', ['verifyIdentity', 'seekHelp'], '通过其他可信关系确认是合理办法，涉及转账时仍要先核实。'),
      ]),
      feedback('s03-d-feedback', 's03-d', ['verifyIdentity'], 's03-safe2', false),
      feedback('s03-e-feedback', 's03-e', ['verifyIdentity'], 's03-safe2', true),
      feedback('s03-f-feedback', 's03-f', ['verifyIdentity', 'seekHelp'], 's03-safe2', false),
      action('s03-safe2', '这里不会访问通讯录，也不会拨打电话。', '用原有联系方式独立核实（模拟）', ['verifyIdentity', 'seekHelp'], 's03-summary', ['选择原有联系方式', '不采用新号码']),
      { id: 's03-summary', kind: 'summary', text: '你完成了“暂停转账＋独立核实身份”的练习。', skills: ['pausePayment', 'verifyIdentity'] },
    ],
  },
  {
    id: 'S04', version: 2, theme: '可疑消息', title: '不明链接不要点',
    description: '练习从不熟悉的入口核实消息，不打开可疑链接。', skills: ['avoidUnknownLinks', 'verifyIdentity'], sourceIds: ['R3', 'R6'], startId: 's04-c1',
    nodes: [
      prompt('s04-c1', '一条陌生消息说“点开链接领取服务”，你并不期待这项服务。你会怎么做？', ['avoidUnknownLinks'], [
        choice('s04-b', '点开看看是什么', 'needs_review', ['avoidUnknownLinks'], '不要打开不明链接。关闭消息，从自己熟悉的官方入口查询。'),
        choice('s04-c', '先不点，请家人帮忙判断', 'uncertain', ['avoidUnknownLinks', 'seekHelp'], '暂停并请可信家人帮助是合理选择，先不要打开链接。'),
        choice('s04-a', '不点链接，从熟悉的官方入口核实', 'protective', ['avoidUnknownLinks', 'verifyIdentity'], '未知链接不点击，从自己熟悉的官方入口核实，能避免进入仿冒页面。'),
      ]),
      feedback('s04-a-feedback', 's04-a', ['avoidUnknownLinks', 'verifyIdentity'], 's04-safe1', false),
      feedback('s04-b-feedback', 's04-b', ['avoidUnknownLinks'], 's04-safe1', true),
      feedback('s04-c-feedback', 's04-c', ['avoidUnknownLinks', 'seekHelp'], 's04-safe1', false),
      action('s04-safe1', '这是模拟按钮，不会打开任何网页。', '不打开链接（模拟）', ['avoidUnknownLinks'], 's04-c2', ['关闭模拟消息', '不打开模拟链接']),
      prompt('s04-c2', '你确实需要使用相关服务时，哪种方式更稳妥？', ['verifyIdentity'], [
        choice('s04-d', '自己打开熟悉的官方应用核实', 'protective', ['verifyIdentity'], '从自己找到的官方入口核实，而不是让陌生消息决定下一步。'),
        choice('s04-e', '继续使用消息里的链接', 'needs_review', ['avoidUnknownLinks'], '不要使用不明链接。自己找到官方入口后再继续。'),
        choice('s04-f', '先暂停，稍后自行核实', 'uncertain', ['verifyIdentity'], '暂停是合理的，不急于在可疑消息里操作。'),
      ]),
      feedback('s04-d-feedback', 's04-d', ['verifyIdentity'], 's04-safe2', false),
      feedback('s04-e-feedback', 's04-e', ['avoidUnknownLinks'], 's04-safe2', true),
      feedback('s04-f-feedback', 's04-f', ['verifyIdentity'], 's04-safe2', false),
      action('s04-safe2', '不会连接真实服务平台。', '从自己熟悉的官方入口核实（模拟）', ['avoidUnknownLinks', 'verifyIdentity'], 's04-summary', ['打开模拟官方入口', '不采用消息链接']),
      { id: 's04-summary', kind: 'summary', text: '你完成了“不点不明链接＋自行核实”的练习。', skills: ['avoidUnknownLinks', 'verifyIdentity'] },
    ],
  },
  {
    id: 'S05', version: 2, theme: '投资风险', title: '高回报承诺先核实',
    description: '练习面对养老投资宣传时暂停付款、核查资质。', skills: ['pausePayment', 'verifyClaims', 'seekHelp'], sourceIds: ['R2', 'R7'], startId: 's05-c1',
    nodes: [
      prompt('s05-c1', '一个养老项目口头承诺“高额回报”，希望你今天付款。你会怎么做？', ['pausePayment', 'verifyClaims'], [
        choice('s05-b', '为了优惠今天先付款', 'needs_review', ['pausePayment'], '不要因口头承诺或催促仓促付款。先暂停，独立核查项目资质。'),
        choice('s05-a', '先不付款，核查资质和合同', 'protective', ['pausePayment', 'verifyClaims'], '高额回报承诺需要谨慎核实。先暂停付款，查证资质并咨询可信人士。'),
        choice('s05-c', '找可信家人一起了解', 'uncertain', ['seekHelp', 'pausePayment'], '请可信家人一起了解是合理选择，付款前应独立核查。'),
      ]),
      feedback('s05-a-feedback', 's05-a', ['pausePayment', 'verifyClaims'], 's05-safe1', false),
      feedback('s05-b-feedback', 's05-b', ['pausePayment'], 's05-safe1', true),
      feedback('s05-c-feedback', 's05-c', ['seekHelp', 'pausePayment'], 's05-safe1', false),
      action('s05-safe1', '这是模拟动作，不会发起付款或提交资料。', '暂缓付款并核查资质（模拟）', ['pausePayment', 'verifyClaims'], 's05-c2', ['暂停模拟付款', '列出需要核查的资质']),
      prompt('s05-c2', '现场“专家”不断保证项目可靠，还催促你不要问太多。下一步怎么处理？', ['verifyClaims'], [
        choice('s05-d', '独立查证资质，咨询可信人士', 'protective', ['verifyClaims', 'seekHelp'], '口头保证不能替代资质核查。通过独立渠道查证，再作决定。'),
        choice('s05-e', '相信专家保证，继续办理', 'needs_review', ['verifyClaims'], '不要仅凭口头保证决定付款。先暂停，独立核查资质和风险。'),
        choice('s05-f', '暂时离开，之后再核实', 'uncertain', ['verifyClaims', 'pausePayment'], '先离开并暂停付款是合理选择，核实前不急于决定。'),
      ]),
      feedback('s05-d-feedback', 's05-d', ['verifyClaims', 'seekHelp'], 's05-safe2', false),
      feedback('s05-e-feedback', 's05-e', ['verifyClaims'], 's05-safe2', true),
      feedback('s05-f-feedback', 's05-f', ['verifyClaims', 'pausePayment'], 's05-safe2', false),
      action('s05-safe2', '这里不会查询或提交任何个人资料。', '独立核查资质并咨询可信人士（模拟）', ['verifyClaims', 'seekHelp'], 's05-summary', ['记录独立核查渠道', '向可信人士咨询']),
      { id: 's05-summary', kind: 'summary', text: '你完成了“暂停付款＋核查资质”的练习。', skills: ['pausePayment', 'verifyClaims'] },
    ],
  },
  {
    id: 'S06', version: 2, theme: '健康消费', title: '“替代治疗”宣传先核实',
    description: '练习不被夸大功效和限时优惠催促，咨询正规医疗机构。', skills: ['pausePayment', 'verifyClaims', 'seekHelp'], sourceIds: ['R5', 'R7'], startId: 's06-c1',
    nodes: [
      prompt('s06-c1', '一场健康讲座宣传某产品能“替代治疗”，现场气氛很热烈。你会怎么做？', ['verifyClaims'], [
        choice('s06-a', '不轻信功效宣传，咨询正规医疗机构', 'protective', ['verifyClaims', 'seekHelp'], '身体不适应去正规医疗机构就诊，不轻信保健品替代治疗的说法。'),
        choice('s06-b', '相信宣传，按讲座建议停用药物', 'needs_review', ['verifyClaims'], '不要擅自停止治疗。身体问题应咨询正规医疗机构。'),
        choice('s06-c', '先不购买，带资料问医生', 'uncertain', ['seekHelp', 'pausePayment'], '先不购买并咨询医生是合理选择，治疗决定应由正规医疗专业人员评估。'),
      ]),
      feedback('s06-a-feedback', 's06-a', ['verifyClaims', 'seekHelp'], 's06-safe1', false),
      feedback('s06-b-feedback', 's06-b', ['verifyClaims'], 's06-safe1', true),
      feedback('s06-c-feedback', 's06-c', ['seekHelp', 'pausePayment'], 's06-safe1', false),
      action('s06-safe1', '这是模拟动作，不会记录任何健康信息。', '不轻信、不替代治疗（模拟）', ['verifyClaims', 'seekHelp'], 's06-c2', ['不采信替代治疗说法', '准备咨询正规医疗机构']),
      prompt('s06-c2', '推销人员说“今天不买就没有优惠”，催促你付款。你会怎么做？', ['pausePayment'], [
        choice('s06-d', '不仓促购买，先咨询正规医生', 'protective', ['pausePayment', 'seekHelp'], '不因限时优惠仓促购买。健康问题先咨询正规医疗机构。'),
        choice('s06-e', '担心错过优惠，立即付款', 'needs_review', ['pausePayment'], '催促和优惠不能证明产品有效。先暂停付款，独立核实。'),
        choice('s06-f', '先离开，和家人商量', 'uncertain', ['seekHelp', 'pausePayment'], '暂停购买并与可信家人商量是合理选择。'),
      ]),
      feedback('s06-d-feedback', 's06-d', ['pausePayment', 'seekHelp'], 's06-safe2', false),
      feedback('s06-e-feedback', 's06-e', ['pausePayment'], 's06-safe2', true),
      feedback('s06-f-feedback', 's06-f', ['seekHelp', 'pausePayment'], 's06-safe2', false),
      action('s06-safe2', '这里不会联系医疗机构或提交个人资料。', '暂缓购买并咨询正规医疗机构（模拟）', ['pausePayment', 'verifyClaims', 'seekHelp'], 's06-summary', ['暂缓模拟购买', '选择正规医疗咨询']),
      { id: 's06-summary', kind: 'summary', text: '你完成了“不轻信功效＋正规咨询”的练习。', skills: ['verifyClaims', 'seekHelp'] },
    ],
  },
  {
    id: 'S07', version: 2, theme: '跨情景复习', title: '消息里的信息保护',
    description: '换一个生活服务情景，再次验证信息保护原则。', skills: ['protectSecrets', 'verifyIdentity', 'avoidUnknownLinks'], sourceIds: ['R1', 'R3', 'R6'], startId: 's07-c1',
    nodes: [
      prompt('s07-c1', '一条陌生消息自称生活服务人员，要求提供验证码并打开链接“登记”。你会怎么做？', ['protectSecrets', 'avoidUnknownLinks'], [
        choice('s07-b', '提供验证码并打开链接', 'needs_review', ['protectSecrets', 'avoidUnknownLinks'], '同样是敏感信息和不明链接风险。停止操作，自己查找官方渠道。'),
        choice('s07-c', '先暂停，请家人一起判断', 'uncertain', ['protectSecrets', 'seekHelp'], '暂停并请可信家人帮助是合理的安全选择。'),
        choice('s07-a', '不提供、不点开，自行核实', 'protective', ['protectSecrets', 'avoidUnknownLinks', 'verifyIdentity'], '你换了一个情景仍识别出信息保护原则，并选择独立核实。'),
      ]),
      feedback('s07-a-feedback', 's07-a', ['protectSecrets', 'avoidUnknownLinks', 'verifyIdentity'], 's07-safe1', false),
      feedback('s07-b-feedback', 's07-b', ['protectSecrets', 'avoidUnknownLinks'], 's07-safe1', true),
      feedback('s07-c-feedback', 's07-c', ['protectSecrets', 'seekHelp'], 's07-safe1', false),
      action('s07-safe1', '这里不会发送验证码、打开网页或拨打电话。', '保护信息并从官方入口核实（模拟）', ['protectSecrets', 'avoidUnknownLinks', 'verifyIdentity'], 's07-summary', ['拒绝提供模拟验证码', '不打开模拟链接', '自行核实']),
      { id: 's07-summary', kind: 'summary', text: '你完成了跨情景的信息保护复习。', skills: ['protectSecrets', 'avoidUnknownLinks'] },
    ],
  },
  {
    id: 'S08', version: 2, theme: '正常服务辨别', title: '核实后再决定',
    description: '练习区分正常数字服务与可疑请求，不把所有消息都当成诈骗。', skills: ['verifyIdentity', 'seekHelp'], sourceIds: ['R3', 'R6'], startId: 's08-c1',
    nodes: [
      prompt('s08-c1', '你本来就在使用一项正规服务，收到一条“建议更新”的消息。哪种处理更稳妥？', ['verifyIdentity'], [
        choice('s08-c', '因为陌生就一律拒绝，永不核实', 'needs_review', ['verifyIdentity'], '不必把正常服务都视为诈骗。先独立核实，再按真实情况决定。'),
        choice('s08-b', '先不操作，请家人陪同核实', 'uncertain', ['seekHelp', 'verifyIdentity'], '暂停并请可信家人陪同是合理选择，核实后再作决定。'),
        choice('s08-a', '自己打开官方应用核实', 'protective', ['verifyIdentity'], '通过自己找到的官方入口核实，能区分正常服务与可疑请求。'),
      ]),
      feedback('s08-a-feedback', 's08-a', ['verifyIdentity'], 's08-safe1', false),
      feedback('s08-b-feedback', 's08-b', ['seekHelp', 'verifyIdentity'], 's08-safe1', false),
      feedback('s08-c-feedback', 's08-c', ['verifyIdentity'], 's08-safe1', true),
      action('s08-safe1', '这是模拟动作，不会连接真实服务。核实后，正常服务可以按实际情况继续。', '已通过自己找到的官方入口核实（模拟）', ['verifyIdentity', 'seekHelp'], 's08-c2', ['打开模拟官方应用', '确认服务提示']),
      prompt('s08-c2', '官方应用显示服务正常，但对方仍要求你提供验证码。下一步怎么处理？', ['verifyIdentity'], [
        choice('s08-d', '不提供验证码，通过官方应用内渠道核实', 'protective', ['verifyIdentity', 'seekHelp'], '服务正常不代表可以索取验证码。继续保护信息，只通过官方应用内渠道沟通。'),
        choice('s08-e', '把验证码发给对方，以便继续检查', 'needs_review', ['verifyIdentity'], '验证码不能交给他人。即使服务正常，也应拒绝并提供官方渠道核实。'),
        choice('s08-f', '暂停操作，请官方客服在应用内协助', 'uncertain', ['verifyIdentity', 'seekHelp'], '暂停并寻求官方应用内帮助是合理选择，不要提供验证码。'),
      ]),
      feedback('s08-d-feedback', 's08-d', ['verifyIdentity', 'seekHelp'], 's08-safe2', false),
      feedback('s08-e-feedback', 's08-e', ['verifyIdentity'], 's08-safe2', true),
      feedback('s08-f-feedback', 's08-f', ['verifyIdentity', 'seekHelp'], 's08-safe2', false),
      action('s08-safe2', '这里不会发送验证码或连接真实客服。', '拒绝验证码并通过官方应用内渠道核实（模拟）', ['verifyIdentity', 'seekHelp'], 's08-summary', ['拒绝提供模拟验证码', '选择官方应用内协助']),
      { id: 's08-summary', kind: 'summary', text: '你完成了“自行核实＋继续保护信息”的练习。', skills: ['verifyIdentity', 'seekHelp'] },
    ],
  },
  {
    id: 'S09', version: 2, theme: '生活服务核查', title: '陌生远程检查要拒绝',
    description: '练习在假冒服务检查中拒绝远程控制，并向官方渠道咨询。', skills: ['rejectRemoteAccess', 'seekHelp'], sourceIds: ['R1', 'R7'], startId: 's09-c1',
    nodes: [
      prompt('s09-c1', '一位陌生人说要做“服务检查”，要求远程控制你的设备。你会怎么做？', ['rejectRemoteAccess'], [
        choice('s09-a', '按对方步骤允许远程控制', 'needs_review', ['rejectRemoteAccess'], '陌生人的远程控制可能暴露设备和账户。不要授权，结束联系并通过官方渠道核实。'),
        choice('s09-b', '拒绝远程控制，结束联系', 'protective', ['rejectRemoteAccess'], '服务检查不需要陌生人控制你的设备。拒绝授权并结束联系是保护行为。'),
        choice('s09-c', '先暂停，不授权', 'uncertain', ['rejectRemoteAccess'], '暂停并拒绝授权是合理的安全行为，不需要冒险试一试。'),
      ]),
      feedback('s09-a-feedback', 's09-a', ['rejectRemoteAccess'], 's09-safe1', true),
      feedback('s09-b-feedback', 's09-b', ['rejectRemoteAccess'], 's09-safe1', false),
      feedback('s09-c-feedback', 's09-c', ['rejectRemoteAccess'], 's09-safe1', false),
      action('s09-safe1', '这里只模拟拒绝授权，不会请求任何设备权限。', '拒绝远程控制并结束联系（模拟）', ['rejectRemoteAccess'], 's09-c2', ['结束模拟联系'], 'contact'),
      prompt('s09-c2', '你仍担心设备或账户安全，下一步怎么做？', ['seekHelp'], [
        choice('s09-d', '通过官方渠道咨询，并保留记录', 'protective', ['seekHelp'], '通过自己找到的官方渠道咨询，并保留必要记录，能获得进一步帮助。'),
        choice('s09-e', '继续让对方检查', 'needs_review', ['seekHelp'], '不要继续让陌生人接触设备。结束联系，改向官方渠道咨询。'),
        choice('s09-f', '请可信家人陪同咨询', 'uncertain', ['seekHelp'], '请可信家人陪同是合理选择，仍应通过官方渠道核实和处理。'),
      ]),
      feedback('s09-d-feedback', 's09-d', ['seekHelp'], 's09-safe2', false),
      feedback('s09-e-feedback', 's09-e', ['seekHelp'], 's09-safe2', true),
      feedback('s09-f-feedback', 's09-f', ['seekHelp'], 's09-safe2', false),
      action('s09-safe2', '这是模拟求助动作，不会拨打真实电话或提交个人资料。', '向官方渠道咨询并保留记录（模拟）', ['seekHelp'], 's09-summary', ['选择官方咨询渠道', '保留模拟记录']),
      { id: 's09-summary', kind: 'summary', text: '你完成了“拒绝远程控制＋官方咨询”的练习。', skills: ['rejectRemoteAccess', 'seekHelp'] },
    ],
  },
];

export const getScenario = (id: string) => SCENARIOS.find((scenario) => scenario.id === id);
export const getNode = (scenario: Scenario, id: string) => scenario.nodes.find((node) => node.id === id);
export const getChoice = (scenario: Scenario, nodeId: string, choiceId: string) => {
  const node = getNode(scenario, nodeId);
  return node?.kind === 'choice' ? node.choices.find((item) => item.id === choiceId) : undefined;
};
export const CONTENT_VERSION = '2026-11-27.4';
