import { homedir } from 'node:os';
import { join } from 'node:path';

/** DSH 配置根：与 dsh-skill-filesystem 的 dshHome 保持同一解析规则。 */
export const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh');
export const AGENTS_HOME = process.env.DSH_AGENTS_HOME || join(homedir(), '.agents');

/** 本插件自己的状态目录（不污染 DSH 其它数据）。 */
export const STATE_DIR = join(DSH_HOME, 'state', 'capability-pack');
export const INDEX_FILE = join(STATE_DIR, 'index.json');
export const INDEX_TSV = join(STATE_DIR, 'index.tsv');
export const MCP_REGISTRY_FILE = join(STATE_DIR, 'mcp-servers.json');
export const BOOT_FILE = join(STATE_DIR, 'boot.json');
export const SAFE_MODE_FLAG = join(STATE_DIR, 'safe-mode.flag');
export const QUARANTINE_FILE = join(STATE_DIR, 'quarantine.json');

/** 用户级技能根：DSH 只发现这一层的 <name>/SKILL.md。 */
export const USER_SKILLS = join(DSH_HOME, 'skills');
/** 市场克隆根：里面是仓库目录，深层的 SKILL.md 不会被 DSH 发现，正好当“仓库”用。 */
export const MARKET_SKILLS = join(DSH_HOME, 'skills-management', 'market', 'skills');
/** 智能体预设（“专家”页数据源）。 */
export const PRESET_DIR = join(DSH_HOME, '.agent-presets');

/** 已加载技能的标记文件，用于安全卸载（不删用户自己的技能）。 */
export const INSTALL_MARKER = '.capability-pack.json';
