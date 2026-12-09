import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { getUpcomingRiceReminderDates } from '../lib/dailyLogReminderLogic';

const REMINDER_KIND = 'rice-plan-daily-log';
const CHANNEL_ID = 'rice-daily-log-reminders';
let permissionRequestedThisSession = false;
let reconciliationQueue = Promise.resolve();

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const getDateFromKey = (dateKey) => {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day, 17, 0, 0, 0);
};

const hasNotificationPermission = (permissions) => {
  if (Platform.OS !== 'ios') return permissions.status === 'granted';
  return [
    Notifications.IosAuthorizationStatus.AUTHORIZED,
    Notifications.IosAuthorizationStatus.PROVISIONAL,
    Notifications.IosAuthorizationStatus.EPHEMERAL,
  ].includes(permissions.ios?.status);
};

async function reconcileDailyLogRemindersInternal(userId, logs = []) {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return 'unsupported';

  const reminderDates = userId ? getUpcomingRiceReminderDates(logs) : [];
  const targetDates = new Set(reminderDates);
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const ownedReminders = scheduled.filter(
    (notification) => notification.content.data?.kind === REMINDER_KIND
  );

  for (const notification of ownedReminders) {
    const data = notification.content.data || {};
    if (data.userId !== userId || !targetDates.has(data.date)) {
      await Notifications.cancelScheduledNotificationAsync(notification.identifier);
    }
  }

  if (!userId || reminderDates.length === 0) return 'no-reminder';

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'เตือนบันทึกกิจกรรม',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  let permissions = await Notifications.getPermissionsAsync();
  if (!hasNotificationPermission(permissions) && !permissionRequestedThisSession) {
    permissionRequestedThisSession = true;
    permissions = await Notifications.requestPermissionsAsync();
  }
  if (!hasNotificationPermission(permissions)) return 'permission-denied';

  const existing = new Set(
    ownedReminders
      .filter((notification) => notification.content.data?.userId === userId)
      .map((notification) => notification.content.data?.date)
  );

  for (const date of reminderDates) {
    if (existing.has(date)) continue;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'ถึงเวลาบันทึกกิจกรรมประจำวัน',
        body: 'ยังไม่พบรายการบันทึกประจำวันสำหรับแผนปลูกข้าวของวันนี้',
        data: { kind: REMINDER_KIND, userId, date },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: getDateFromKey(date),
      },
    });
  }

  return 'scheduled';
}

export function reconcileDailyLogReminders(userId, logs = []) {
  const operation = () => reconcileDailyLogRemindersInternal(userId, logs);
  const result = reconciliationQueue.then(operation, operation);
  reconciliationQueue = result.then(() => undefined, () => undefined);
  return result;
}
