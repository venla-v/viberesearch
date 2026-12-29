import { router } from 'expo-router';
import { View } from 'react-native';
import { useDialog } from '../../components/Dialog';
import { Button, EmptyState, IconButton, ListItem, Screen } from '../../components/ui';
import { findExercise } from '../../core/exerciseLibrary';
import { sortedTemplates } from '../../core/templates';
import type { Template } from '../../core/types';
import { t } from '../../i18n';
import { deleteTemplate, duplicateTemplate, newTemplate, startWorkout } from '../../store/actions';
import { useAppState } from '../../store/store';
import { useTheme } from '../../theme/theme';

export default function Templates() {
  const templates = useAppState((d) => d.templates);
  const custom = useAppState((d) => d.exercises);
  const active = useAppState((d) => d.active);
  const dialog = useDialog();
  const c = useTheme();

  async function create() {
    const name = await dialog.prompt({ title: t('templates.new'), label: t('templates.newName'), defaultValue: '' });
    if (name === null) return;
    const tpl = newTemplate(name.trim());
    router.push({ pathname: '/template/[id]', params: { id: tpl.id } });
  }

  async function remove(tpl: Template) {
    const ok = await dialog.confirm({
      title: t('templates.deleteTitle', { name: tpl.name }),
      message: t('templates.deleteMessage'),
      confirmLabel: t('common.delete'),
      destructive: true,
    });
    if (ok) deleteTemplate(tpl.id);
  }

  async function start(tpl: Template) {
    if (active) {
      router.push('/');
      return;
    }
    startWorkout(tpl.id);
    router.push('/workout');
  }

  const list = sortedTemplates(templates);
  return (
    <Screen>
      <Button label={t('templates.new')} icon="plus" onPress={create} testID="new-template" />
      {list.length === 0 ? <EmptyState text={t('templates.empty')} /> : null}
      {list.map((tpl) => (
        <ListItem
          key={tpl.id}
          title={tpl.name}
          subtitle={
            tpl.exercises.length
              ? tpl.exercises
                  .map((e) => findExercise(custom, e.exerciseId)?.name ?? t('common.unknownExercise'))
                  .join(', ')
              : t('templates.noExercises')
          }
          onPress={() => router.push({ pathname: '/template/[id]', params: { id: tpl.id } })}
          accessibilityLabel={`${t('common.edit')}: ${tpl.name}`}
          right={
            <View style={{ flexDirection: 'row' }}>
              <IconButton
                icon="play"
                label={`${t('templates.start')}: ${tpl.name}`}
                onPress={() => start(tpl)}
                color={c.success}
              />
              <IconButton
                icon="copy"
                label={`${t('templates.duplicate')}: ${tpl.name}`}
                onPress={() => duplicateTemplate(tpl.id)}
              />
              <IconButton
                icon="trash"
                label={`${t('common.delete')}: ${tpl.name}`}
                onPress={() => remove(tpl)}
                color={c.danger}
              />
            </View>
          }
        />
      ))}
    </Screen>
  );
}
