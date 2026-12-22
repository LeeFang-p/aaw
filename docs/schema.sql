-- ============================================================================
-- AAWLab sEMG Training Platform - MySQL 8.0+ DDL Schema
-- Maps 1:1 to backend/server.js & backend/data/store.json
-- Charset: utf8mb4 / Collation: utf8mb4_unicode_ci
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `aawlab`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

USE `aawlab`;

-- ----------------------------------------------------------------------------
-- 1. 管理后台账号表 (store.adminUsers)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `admin_users` (
  `id`            VARCHAR(64)  NOT NULL COMMENT '账号ID，如 usr_admin',
  `username`      VARCHAR(64)  NOT NULL COMMENT '登录用户名',
  `display_name`  VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '显示名称',
  `role`          VARCHAR(32)  NOT NULL DEFAULT 'viewer' COMMENT '角色: admin / therapist / viewer',
  `password_hash` VARCHAR(255) NOT NULL COMMENT '密码哈希 (scrypt/bcrypt)',
  `enabled`       TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '是否启用: 1启用 0禁用',
  `last_login_at` DATETIME(3)  NULL COMMENT '最近登录时间',
  `created_at`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_admin_users_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='管理后台账号表';

-- ----------------------------------------------------------------------------
-- 2. 后台登录会话令牌表
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `admin_sessions` (
  `token`      VARCHAR(128) NOT NULL COMMENT '会话令牌',
  `user_id`    VARCHAR(64)  NOT NULL COMMENT '关联 admin_users.id',
  `expires_at` DATETIME(3)  NOT NULL COMMENT '过期时间',
  `created_at` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`token`),
  KEY `idx_admin_sessions_user` (`user_id`),
  KEY `idx_admin_sessions_exp` (`expires_at`),
  CONSTRAINT `fk_admin_sessions_user` FOREIGN KEY (`user_id`) REFERENCES `admin_users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='管理后台登录会话表';

-- ----------------------------------------------------------------------------
-- 3. 训练用户档案表 (store.patients)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `patients` (
  `id`            VARCHAR(32)  NOT NULL COMMENT '用户专属编号，如 P001',
  `name`          VARCHAR(64)  NOT NULL COMMENT '姓名或昵称',
  `ward`          VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '病房 / 护理单元',
  `nick_name`     VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '微信昵称',
  `avatar_url`    VARCHAR(512) NOT NULL DEFAULT '' COMMENT '头像地址',
  `wx_open_id`    VARCHAR(64)  NULL COMMENT '微信小程序 openid (唯一)',
  `wx_code`       VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '最近一次微信登录凭证摘要',
  `muscle`        VARCHAR(64)  NOT NULL DEFAULT '小腿三头肌' COMMENT '目标训练肌群',
  `stage`         VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '阶段标签',
  `preset_id`     VARCHAR(32)  NOT NULL DEFAULT 'mid_endurance' COMMENT '关联阈值方案ID',
  `last_login_at` DATETIME(3)  NULL COMMENT '最近登录时间',
  `created_at`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_patients_wx_open_id` (`wx_open_id`),
  KEY `idx_patients_ward` (`ward`),
  KEY `idx_patients_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='训练用户档案表';

-- ----------------------------------------------------------------------------
-- 4. 肌电安全阈值与统一百分比区间配置表 (store.configs)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `threshold_configs` (
  `patient_id`              VARCHAR(32)   NOT NULL COMMENT '用户ID，全局默认值为 default',
  `device_id`               VARCHAR(64)   NOT NULL DEFAULT 'default' COMMENT '绑定设备ID',
  `preset_id`               VARCHAR(32)   NOT NULL DEFAULT 'mid_endurance' COMMENT '预设方案ID',
  `label`                   VARCHAR(128)  NOT NULL DEFAULT '全局默认方案' COMMENT '方案显示名称',
  `unit`                    VARCHAR(16)   NOT NULL DEFAULT 'mV' COMMENT '肌电单位',
  `recommended_game`        VARCHAR(32)   NOT NULL DEFAULT 'cruise' COMMENT '推荐模式',
  `target_min_mv`           DECIMAL(8,2)  NOT NULL DEFAULT 70.00 COMMENT '目标发力下限 (mV)',
  `release_threshold_mv`    DECIMAL(8,2)  NOT NULL DEFAULT 45.00 COMMENT '放松回落阈值 (mV)',
  `warning_threshold_mv`    DECIMAL(8,2)  NOT NULL DEFAULT 180.00 COMMENT '边缘预警阈值 (mV)',
  `danger_threshold_mv`     DECIMAL(8,2)  NOT NULL DEFAULT 260.00 COMMENT '安全红线上限 (mV)',
  `max_display_mv`          DECIMAL(8,2)  NOT NULL DEFAULT 350.00 COMMENT '量程显示上限 (mV)',
  `lower_bound_pct`         DECIMAL(5,2)  NOT NULL DEFAULT 70.00 COMMENT '个人基准合格下限 (%)',
  `upper_bound_pct`         DECIMAL(5,2)  NOT NULL DEFAULT 130.00 COMMENT '个人基准合格上限 (%)',
  `calibration_reps`        INT           NOT NULL DEFAULT 5 COMMENT '赛前自动校准次数',
  `target_reps`             INT           NOT NULL DEFAULT 20 COMMENT '单组默认目标次数',
  `hold_sec`                INT           NOT NULL DEFAULT 4 COMMENT '单次踩油门保持秒数',
  `min_in_range_ratio`      INT           NOT NULL DEFAULT 60 COMMENT '单次动作有效停留占比门槛 (%)',
  `relax_bound_pct`         INT           NOT NULL DEFAULT 30 COMMENT '放松回落上限 (%)',
  `ramp_grace_ms`           INT           NOT NULL DEFAULT 500 COMMENT '起手反应宽容时间 (ms)',
  `inactive_warn_days`      INT           NOT NULL DEFAULT 2 COMMENT '久未训练预警天数',
  `work_sec`                INT           NOT NULL DEFAULT 5 COMMENT '发力阶段时长(s)',
  `rest_sec`                INT           NOT NULL DEFAULT 5 COMMENT '放松阶段时长(s)',
  `session_goal_sec`        INT           NOT NULL DEFAULT 120 COMMENT '单次训练目标时长(s)',
  `sustain_duration_ms`     INT           NOT NULL DEFAULT 300 COMMENT '告警持续判定窗口(ms)',
  `cooldown_ms`             INT           NOT NULL DEFAULT 2500 COMMENT '告警冷却时长(ms)',
  `auto_pause_on_danger`    TINYINT(1)    NOT NULL DEFAULT 0 COMMENT '越线自动暂停',
  `alert_audio`             TINYINT(1)    NOT NULL DEFAULT 1 COMMENT '语音/声音警示',
  `alert_vibrate`           TINYINT(1)    NOT NULL DEFAULT 1 COMMENT '震动警示',
  `notch_50hz`              TINYINT(1)    NOT NULL DEFAULT 1 COMMENT '50Hz 工频陷波',
  `block_while_charging`    TINYINT(1)    NOT NULL DEFAULT 0 COMMENT '充电时禁止训练',
  `redline_enabled`         TINYINT(1)    NOT NULL DEFAULT 1 COMMENT '是否启用安全红线守护',
  `difficulty_ramp_enabled` TINYINT(1)    NOT NULL DEFAULT 1 COMMENT '是否启用动态难度递增',
  `difficulty_max_scale`    DECIMAL(4,2)  NOT NULL DEFAULT 1.60 COMMENT '最大难度倍率',
  `difficulty_ramp_sec`     INT           NOT NULL DEFAULT 90 COMMENT '难度递增周期(s)',
  `battle_enabled`          TINYINT(1)    NOT NULL DEFAULT 1 COMMENT '是否启用联机对战',
  `enabled_games_json`      JSON          NULL COMMENT '模块启用开关 JSON',
  `game_params_json`        JSON          NULL COMMENT '扩展参数 JSON',
  `updated_at`              DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`patient_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='肌电安全阈值与百分比区间配置表';

-- ----------------------------------------------------------------------------
-- 5. 训练记录明细表 (store.sessions)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `training_sessions` (
  `id`              VARCHAR(64)  NOT NULL COMMENT '训练记录ID',
  `patient_id`      VARCHAR(32)  NOT NULL COMMENT '用户ID',
  `patient_name`    VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '用户名称快照',
  `ward`            VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '病房/护理单元快照',
  `device_id`       VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '设备ID',
  `game_mode`       VARCHAR(32)  NOT NULL COMMENT '模式: ankle_keep / ankle_beat / cruise / dino / raiden / inflate / slice',
  `game_title`      VARCHAR(128) NOT NULL DEFAULT '' COMMENT '模式展示名称',
  `foot`            VARCHAR(16)  NULL COMMENT '左右脚: left / right',
  `posture`         VARCHAR(16)  NULL COMMENT '姿态: lying / standing',
  `score`           INT          NOT NULL DEFAULT 0 COMMENT '得分',
  `qualified_reps`  INT          NOT NULL DEFAULT 0 COMMENT '合格次数',
  `completed_reps`  INT          NOT NULL DEFAULT 0 COMMENT '完成总次数',
  `under_reps`      INT          NOT NULL DEFAULT 0 COMMENT '发力偏低次数',
  `over_reps`       INT          NOT NULL DEFAULT 0 COMMENT '用力过猛次数',
  `relax_fail_reps` INT          NOT NULL DEFAULT 0 COMMENT '放松不彻底次数',
  `target_reps`     INT          NOT NULL DEFAULT 0 COMMENT '目标总次数',
  `compliance_rate` DECIMAL(5,2) NOT NULL DEFAULT 0.00 COMMENT '合格率/达标率 (%)',
  `duration_sec`    INT          NOT NULL DEFAULT 0 COMMENT '训练时长(s)',
  `max_rms_mv`      DECIMAL(8,2) NOT NULL DEFAULT 0.00 COMMENT '峰值 RMS (mV)',
  `avg_rms_mv`      DECIMAL(8,2) NOT NULL DEFAULT 0.00 COMMENT '平均 RMS (mV)',
  `baseline_mv`     DECIMAL(8,2) NOT NULL DEFAULT 0.00 COMMENT '当次个人基准 (mV)',
  `range_min_mv`    DECIMAL(8,2) NULL COMMENT '合格区间下限 (mV)',
  `range_max_mv`    DECIMAL(8,2) NULL COMMENT '合格区间上限 (mV)',
  `alert_count`     INT          NOT NULL DEFAULT 0 COMMENT '红线告警次数',
  `source`          VARCHAR(16)  NOT NULL DEFAULT 'ble' COMMENT '数据来源: ble / simulator',
  `envelope_curve`  JSON         NULL COMMENT '清洗后肌电包络采样曲线 JSON',
  `created_at`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_sessions_patient_created` (`patient_id`, `created_at` DESC),
  KEY `idx_sessions_mode_created` (`game_mode`, `created_at` DESC),
  KEY `idx_sessions_created` (`created_at` DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='训练记录明细表';

-- ----------------------------------------------------------------------------
-- 6. 安全红线告警记录表 (store.alerts)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `safety_alerts` (
  `id`           VARCHAR(64)  NOT NULL COMMENT '告警ID',
  `patient_id`   VARCHAR(32)  NOT NULL COMMENT '用户ID',
  `patient_name` VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '用户名称快照',
  `device_id`    VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '设备ID',
  `device_name`  VARCHAR(64)  NOT NULL DEFAULT '' COMMENT '设备名称',
  `level`        VARCHAR(16)  NOT NULL DEFAULT 'danger' COMMENT '等级: warn / danger',
  `rms_mv`       DECIMAL(8,2) NOT NULL DEFAULT 0.00 COMMENT '触发时 RMS (mV)',
  `peak_mv`      DECIMAL(8,2) NOT NULL DEFAULT 0.00 COMMENT '峰值 RMS (mV)',
  `threshold_mv` DECIMAL(8,2) NOT NULL DEFAULT 0.00 COMMENT '当时安全红线阈值 (mV)',
  `sustain_ms`   INT          NOT NULL DEFAULT 0 COMMENT '超标持续时长 (ms)',
  `source`       VARCHAR(16)  NOT NULL DEFAULT 'ble' COMMENT '数据来源: ble / simulator',
  `acknowledged` TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否已核查确认',
  `note`         VARCHAR(255) NOT NULL DEFAULT '' COMMENT '核查备注',
  `created_at`   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `ack_at`       DATETIME(3)  NULL COMMENT '核查时间',
  PRIMARY KEY (`id`),
  KEY `idx_alerts_patient_created` (`patient_id`, `created_at` DESC),
  KEY `idx_alerts_ack` (`acknowledged`, `created_at` DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='安全红线告警记录表';

-- ----------------------------------------------------------------------------
-- 7. 单脚踝泵 7 天 × 4 时段打卡表 (store.ankle.checkins)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `ankle_checkins` (
  `id`              BIGINT       NOT NULL AUTO_INCREMENT,
  `patient_id`      VARCHAR(32)  NOT NULL COMMENT '用户ID',
  `checkin_date`    DATE         NOT NULL COMMENT '打卡日期 (UTC+8)',
  `slot_key`        VARCHAR(16)  NOT NULL COMMENT '时段: morning(9点) / noon(13点) / afternoon(17点) / evening(21点)',
  `foot`            VARCHAR(16)  NOT NULL DEFAULT 'left' COMMENT 'left / right',
  `posture`         VARCHAR(16)  NOT NULL DEFAULT 'lying' COMMENT 'lying / standing',
  `mode`            VARCHAR(16)  NOT NULL DEFAULT 'keep' COMMENT 'keep / beat',
  `sets_completed`  INT          NOT NULL DEFAULT 0 COMMENT '已完成次数',
  `qualified_reps`  INT          NOT NULL DEFAULT 0 COMMENT '合格次数',
  `target_sets`     INT          NOT NULL DEFAULT 20 COMMENT '时段目标次数',
  `avg_rms_mv`      DECIMAL(8,2) NOT NULL DEFAULT 0.00 COMMENT '平均 RMS (mV)',
  `baseline_mv`     DECIMAL(8,2) NOT NULL DEFAULT 0.00 COMMENT '个人基准 (mV)',
  `range_min_mv`    DECIMAL(8,2) NOT NULL DEFAULT 0.00 COMMENT '合格下限 (mV)',
  `range_max_mv`    DECIMAL(8,2) NOT NULL DEFAULT 0.00 COMMENT '合格上限 (mV)',
  `compliance_rate` DECIMAL(5,2) NOT NULL DEFAULT 0.00 COMMENT '合格率 (%)',
  `status`          VARCHAR(16)  NOT NULL DEFAULT 'none' COMMENT 'none / partial / done',
  `updated_at`      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_ankle_checkin` (`patient_id`, `checkin_date`, `slot_key`),
  KEY `idx_ankle_checkin_date` (`checkin_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='单脚踝泵 4 时段打卡执行表';

-- ----------------------------------------------------------------------------
-- 8. 用户踝泵训练偏好与校准基准表 (store.ankle.settings)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `ankle_user_settings` (
  `patient_id`       VARCHAR(32)  NOT NULL COMMENT '用户ID',
  `foot`             VARCHAR(16)  NOT NULL DEFAULT 'left' COMMENT '默认训练脚: left / right',
  `posture`          VARCHAR(16)  NOT NULL DEFAULT 'lying' COMMENT '默认姿态: lying / standing',
  `hold_sec`         INT          NOT NULL DEFAULT 4 COMMENT '保持秒数 (3-5)',
  `personal_base_mv` DECIMAL(8,2) NULL COMMENT '前 5 次自动校准基准值 (mV)',
  `range_min_mv`     DECIMAL(8,2) NULL COMMENT '计算后个人合格下限 (mV)',
  `range_max_mv`     DECIMAL(8,2) NULL COMMENT '计算后个人合格上限 (mV)',
  `updated_at`       DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`patient_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='用户踝泵偏好与校准基准表';

-- ----------------------------------------------------------------------------
-- 9. 基础字典维护表 (store.dictionaries)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `dictionaries` (
  `id`         BIGINT       NOT NULL AUTO_INCREMENT,
  `category`   VARCHAR(32)  NOT NULL COMMENT '分类: muscle / stage',
  `label`      VARCHAR(64)  NOT NULL COMMENT '字典项名称',
  `sort_order` INT          NOT NULL DEFAULT 0 COMMENT '排序',
  `enabled`    TINYINT(1)   NOT NULL DEFAULT 1 COMMENT '是否启用',
  `updated_at` DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_dict_cat_label` (`category`, `label`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='基础字典表';

-- ----------------------------------------------------------------------------
-- 10. 达标率汇总表 (store.complianceSummary)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `compliance_summary` (
  `patient_id`         VARCHAR(32)  NOT NULL COMMENT '用户ID 或 all',
  `total_sessions`     INT          NOT NULL DEFAULT 0,
  `avg_compliance`     DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `total_duration_sec` INT          NOT NULL DEFAULT 0,
  `total_alerts`       INT          NOT NULL DEFAULT 0,
  `max_rms_mv`         DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  `rows_json`          JSON         NULL COMMENT '按游戏模式维度统计明细 JSON',
  `updated_at`         DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`patient_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='达标汇总统计缓存表';

-- ----------------------------------------------------------------------------
-- 11. 联机对战房间表 (store.battle)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `battle_rooms` (
  `room_code`  VARCHAR(16) NOT NULL COMMENT '房间号',
  `game_mode`  VARCHAR(32) NOT NULL DEFAULT 'cruise',
  `status`     VARCHAR(16) NOT NULL DEFAULT 'waiting' COMMENT 'waiting / playing / finished',
  `host_id`    VARCHAR(32) NOT NULL COMMENT '房主 user/patient id',
  `guest_id`   VARCHAR(32) NULL COMMENT '访客 user/patient id',
  `state_json` JSON        NULL COMMENT '双方实时分数与状态快照 JSON',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`room_code`),
  KEY `idx_battle_status` (`status`, `created_at` DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='联机对战房间表';

-- ----------------------------------------------------------------------------
-- 默认初始化数据（全局默认阈值 + 字典项）
-- ----------------------------------------------------------------------------
INSERT INTO `threshold_configs` (`patient_id`, `label`, `lower_bound_pct`, `upper_bound_pct`, `calibration_reps`, `target_reps`, `hold_sec`)
VALUES ('default', '全局默认安全方案', 70.00, 130.00, 5, 20, 4)
ON DUPLICATE KEY UPDATE `updated_at` = VALUES(`updated_at`);

INSERT INTO `dictionaries` (`category`, `label`, `sort_order`) VALUES
  ('muscle', '小腿三头肌 (腓肠肌/比目鱼肌)', 1),
  ('muscle', '胫骨前肌', 2),
  ('muscle', '股四头肌 (VMO)', 3),
  ('muscle', '前臂屈腕肌群', 4),
  ('stage',  '入门热身', 1),
  ('stage',  '标准训练', 2),
  ('stage',  '进阶耐力', 3)
ON DUPLICATE KEY UPDATE `sort_order` = VALUES(`sort_order`);
