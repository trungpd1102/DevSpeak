import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Planet } from '../../components/Planet';
import { Button, Card, Clay, Icon, layout, Notice, ProgressBar, Screen, T, type IconName } from '../../components/ui';
import { formatDate, useT, type Dict } from '../../i18n';
import { dateKey, formatClock, weekOf } from '../../lib/dates';
import { dayLog, isActive, streakDays, tasksFor, type DayMap, type Task, type TaskId } from '../../lib/progress';
import { useStorageError, useStore } from '../../lib/store';
import { EDGE, RADIUS, SPACE, useActivity, useColors } from '../../lib/theme';

const TASK_LINKS: Record<TaskId, { icon: IconName; href: Href }> = {
  cards: { icon: 'layers', href: '/cards' },
  dictation: { icon: 'headphones', href: '/listen' },
  pairs: { icon: 'volume-2', href: '/listen?part=pairs' },
  speak: { icon: 'mic', href: '/speak' },
};

function taskCount(t: Dict, task: Task): string {
  if (task.id === 'cards') return t.today.left(task.total - task.done);
  if (task.id === 'speak') return `${formatClock(task.done)} / ${formatClock(task.total)}`;
  return `${task.done} / ${task.total}`;
}

function headline(t: Dict, left: number, total: number): string {
  if (left === 0) return t.today.allDone;
  return left === total ? t.today.start : t.today.partsLeft(left);
}

function WeekStrip({ days, now }: { days: DayMap; now: Date }) {
  const colors = useColors();
  const t = useT();
  return (
    <View style={styles.week}>
      {weekOf(now).map((date, index) => {
        const isDone = isActive(dayLog(days, date));
        const isToday = dateKey(date) === dateKey(now);
        const day = t.today.weekdays[index];
        return (
          <View key={dateKey(date)} style={styles.day} accessible accessibilityLabel={t.today.dayStatus(day, isDone)}>
            <T variant="tiny" tone={isToday ? 'text' : 'muted'}>{day}</T>
            <View
              style={[
                styles.dot,
                { borderColor: isToday || isDone ? colors.primary : colors.line, backgroundColor: isDone ? colors.primary : colors.card },
              ]}
            >
              {isDone ? <Icon name="check" size={16} tone="onPrimary" /> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function TaskRow({ task }: { task: Task }) {
  const colors = useColors();
  const activity = useActivity(task.id);
  const t = useT();
  const { icon, href } = TASK_LINKS[task.id];
  const { title, why } = t.today.tasks[task.id];
  const count = taskCount(t, task);
  return (
    <Clay
      face={colors.card}
      edge={colors.edge}
      border={colors.line}
      edgeHeight={EDGE.card}
      radius={RADIUS.card}
      onPress={() => router.navigate(href)}
      accessibilityRole="link"
      accessibilityLabel={`${title}, ${count}, ${t.today.taskStatus(task.isDone, task.minutes)}`}
      faceStyle={styles.task}
    >
      <View style={[styles.taskIcon, { backgroundColor: activity.fill, borderColor: activity.edge }]}>
        <Icon name={task.isDone ? 'check' : icon} color={activity.onFill} />
      </View>
      <View style={[layout.grow, layout.stack]}>
        <View style={layout.between}>
          <T variant="heading" style={{ color: activity.text }}>{title}</T>
          <T variant="small" tone="muted">{task.isDone ? t.today.done : t.today.minutes(task.minutes)}</T>
        </View>
        <T variant="small" tone="muted">{why}</T>
        <View style={layout.row}>
          <View style={layout.grow}>
            <ProgressBar value={task.total === 0 ? 1 : task.done / task.total} label={title} color={activity.fill} />
          </View>
          <T variant="number" tone="muted">{count}</T>
        </View>
      </View>
    </Clay>
  );
}

export default function TodayScreen() {
  const { days, srs, deck, recordings, sync } = useStore();
  const t = useT();
  const hasStorageError = useStorageError();
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(useCallback(() => setNow(new Date()), []));

  const tasks = tasksFor(days, srs, deck, now);
  const left = tasks.filter((task) => !task.isDone).length;
  const isSpeakingDone = tasks.some((task) => task.id === 'speak' && task.isDone);
  const streak = streakDays(days, now);

  return (
    <Screen>
      {hasStorageError ? <Notice>{t.common.storageError}</Notice> : null}
      {sync.isSessionEnded ? (
        <View style={layout.stack}>
          <Notice>{t.auth.sessionEnded}</Notice>
          <Button label={t.auth.login} icon="log-in" kind="outline" onPress={() => router.push('/login')} />
        </View>
      ) : null}
      <View style={layout.between}>
        <T variant="small" tone="muted">{formatDate(t, now, { weekday: 'long', day: 'numeric', month: 'long' })}</T>
        <Button label={t.settings.title} icon="settings" kind="quiet" accessibilityLabel={t.settings.open} onPress={() => router.push('/settings')} />
      </View>
      <View style={layout.between}>
        <View style={layout.grow}>
          <T variant="title">{headline(t, left, tasks.length)}</T>
          {streak > 1 ? <T variant="label" tone="primaryText">{t.today.streak(streak)}</T> : null}
        </View>
        <Planet size={84} />
      </View>
      <WeekStrip days={days} now={now} />
      {recordings.length === 0 ? (
        <Card tone="tint">
          <T variant="heading" tone="onTint">{t.today.baselineTitle}</T>
          <T tone="onTint">{t.today.baselineBody}</T>
          <Button label={t.today.baselineButton} icon="mic" kind="accent" onPress={() => router.navigate('/speak')} />
        </Card>
      ) : null}
      <View style={styles.tasks}>
        {tasks.map((task) => <TaskRow key={task.id} task={task} />)}
      </View>
      {recordings.length > 0 && !isSpeakingDone ? (
        <View style={layout.stack}>
          <T variant="small" tone="muted" center>{t.today.tired}</T>
          <Button label={t.today.tiredButton} icon="mic" kind="outline" onPress={() => router.navigate('/speak')} />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: SPACE.xs },
  dot: { width: 34, height: 34, borderRadius: 17, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  tasks: { gap: SPACE.md },
  task: { flexDirection: 'row', gap: SPACE.md, padding: SPACE.lg },
  taskIcon: {
    width: 44, height: 44, borderRadius: RADIUS.small, borderBottomWidth: 4,
    alignItems: 'center', justifyContent: 'center',
  },
});
