import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { fetchMessageThreads } from "../../../api/messagesApi";
import { fetchSubPendingCountThunk } from "../../../store/slices/substitutionsSlice";
import { afterFirstContent } from "../../../utils/afterFirstContent";

const MESSAGE_ROLES = ["admin", "teacher", "department_principal", "staff"];

/** Polls what the menus show as waiting, once a minute; returns unread messages. */
const useNavAlerts = (role) => {
  const dispatch = useDispatch();
  const [unreadCount, setUnreadCount] = useState(0);
  const canSeeMessages = MESSAGE_ROLES.includes(role);
  const isTeacher = role === "teacher";

  useEffect(() => {
    if (!canSeeMessages) return undefined;
    let isMounted = true;

    const loadUnreadCount = async () => {
      try {
        const data = await fetchMessageThreads({ page: 1, limit: 1 });
        if (isMounted) setUnreadCount(data?.unreadCount || 0);
      } catch {
        if (isMounted) setUnreadCount(0);
      }
    };

    const cancelFirstLoad = afterFirstContent(loadUnreadCount);
    const intervalId = window.setInterval(loadUnreadCount, 60000);

    return () => {
      isMounted = false;
      cancelFirstLoad();
      window.clearInterval(intervalId);
    };
  }, [canSeeMessages]);

  useEffect(() => {
    if (!isTeacher) return undefined;
    const load = () => dispatch(fetchSubPendingCountThunk());
    const cancelFirstLoad = afterFirstContent(load);
    const intervalId = window.setInterval(load, 60000);

    return () => {
      cancelFirstLoad();
      window.clearInterval(intervalId);
    };
  }, [dispatch, isTeacher]);

  return canSeeMessages ? unreadCount : 0;
};

export default useNavAlerts;
