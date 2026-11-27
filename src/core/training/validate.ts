import { SCENARIOS } from '../../content/scenarios';
import { SOURCES } from '../../content/sources';
import { SKILL_IDS, type Scenario, type SkillId } from '../types';

export function validateScenario(scenario: Scenario): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const choiceIds = new Set<string>();
  const sourceIds = new Set(SOURCES.map((source) => source.id));
  const isSkill = (skill: string): skill is SkillId => SKILL_IDS.includes(skill as SkillId);
  const checkSkills = (skills: SkillId[], location: string) => {
    if (!skills.length || skills.some((skill) => !isSkill(skill))) errors.push(`${location}: invalid skills`);
  };
  if (!scenario.nodes.length) errors.push(`${scenario.id}: no nodes`);
  if (!sourceIds.has(scenario.sourceIds[0] ?? '')) errors.push(`${scenario.id}: no valid source`);
  checkSkills(scenario.skills, scenario.id);
  for (const node of scenario.nodes) {
    if (ids.has(node.id)) errors.push(`${scenario.id}: duplicate node ${node.id}`);
    ids.add(node.id);
    checkSkills(node.skills, node.id);
    if (node.kind === 'choice') {
      if (!node.choices.length) errors.push(`${node.id}: no choices`);
      for (const item of node.choices) {
        if (choiceIds.has(item.id)) errors.push(`${scenario.id}: duplicate choice ${item.id}`);
        choiceIds.add(item.id);
        checkSkills(item.skills, item.id);
        if (!item.feedback.trim()) errors.push(`${item.id}: no feedback`);
      }
    }
    if (node.kind === 'feedback') {
      const parent = scenario.nodes.find((candidate) => candidate.kind === 'choice' && candidate.choices.some((item) => item.id === node.choiceId));
      if (!parent) errors.push(`${node.id}: invalid choice reference`);
      else {
        const selected = parent.kind === 'choice' ? parent.choices.find((item) => item.id === node.choiceId) : undefined;
        if (selected && selected.nextId !== node.id) errors.push(`${node.id}: feedback does not match choice`);
        if (selected && node.retry !== (selected.safety === 'needs_review')) errors.push(`${node.id}: invalid retry`);
      }
    }
  }
  const nodes = new Map(scenario.nodes.map((node) => [node.id, node]));
  const reference = (from: string, to: string) => {
    if (!nodes.has(to)) errors.push(`${from}: missing reference ${to}`);
  };
  if (!nodes.has(scenario.startId)) errors.push(`${scenario.id}: missing start node`);
  for (const node of scenario.nodes) {
    if (node.kind === 'choice') node.choices.forEach((item) => reference(node.id, item.nextId));
    if (node.kind === 'feedback') reference(node.id, node.safeActionId);
    if (node.kind === 'safeAction') reference(node.id, node.nextId);
  }
  const reachable = new Set<string>();
  const visit = (id: string, path: Set<string>) => {
    if (path.has(id)) { errors.push(`${scenario.id}: cycle ${id}`); return; }
    if (reachable.has(id) || !nodes.has(id)) return;
    reachable.add(id);
    const node = nodes.get(id)!;
    const nextPath = new Set(path).add(id);
    if (node.kind === 'choice') node.choices.forEach((item) => visit(item.nextId, nextPath));
    if (node.kind === 'feedback') visit(node.safeActionId, nextPath);
    if (node.kind === 'safeAction') visit(node.nextId, nextPath);
  };
  visit(scenario.startId, new Set());
  for (const id of ids) if (!reachable.has(id)) errors.push(`${scenario.id}: unreachable ${id}`);
  const retryParent = (nodeId: string): string => scenario.nodes.find((node) => node.kind === 'choice' && node.choices.some((item) => item.nextId === nodeId))?.id ?? '';
  for (const node of scenario.nodes.filter((item) => item.kind === 'feedback' && item.retry)) {
    const parentId = retryParent(node.id);
    const parent = nodes.get(parentId);
    if (parent?.kind !== 'choice' || !parent.choices.some((item) => item.safety !== 'needs_review')) errors.push(`${node.id}: no protective exit`);
  }
  const canFinish = (id: string, visited = new Set<string>()): boolean => {
    if (visited.has(id)) return false;
    const node = nodes.get(id);
    if (!node) return false;
    if (node.kind === 'summary') return true;
    const nextVisited = new Set(visited).add(id);
    if (node.kind === 'choice') return node.choices.some((item) => item.safety !== 'needs_review' && canFinish(item.nextId, nextVisited));
    if (node.kind === 'feedback') return !node.retry && canFinish(node.safeActionId, nextVisited);
    return canFinish(node.nextId, nextVisited);
  };
  if (!canFinish(scenario.startId)) errors.push(`${scenario.id}: no protective path to summary`);
  for (const node of scenario.nodes.filter((item) => item.kind === 'choice')) {
    for (const item of node.choices.filter((choice) => choice.safety !== 'needs_review')) {
      if (!canFinish(item.nextId)) errors.push(`${item.id}: protective branch cannot finish`);
    }
  }
  return errors;
}

export function validateAllScenarios() {
  return SCENARIOS.flatMap(validateScenario);
}
