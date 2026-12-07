package io.github.animalnocturno.bateriainfo;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Permite a la página actualizar el widget de la pantalla de inicio. */
@CapacitorPlugin(name = "BateriaWidget")
public class WidgetPlugin extends Plugin {
    @PluginMethod
    public void update(PluginCall call) {
        BateriaWidget.save(getContext(), call.getString("soc", "--"), call.getString("text", ""), call.getString("level", ""));
        call.resolve();
    }
}
